"""The voice state machine (no audio I/O here, so it is fully testable).

    SLEEP ──wake word──▶ ACTIVE ──utterance──▶ PROCESSING ──▶ SPEAKING ──▶ ACTIVE
      ▲                    │  (idle timer runs only in ACTIVE, i.e. after JARVIS
      │                    │   finished speaking; paused while the user talks)
      └─ "Всё, спасибо" / idle timeout ◀┘

The engine feeds it ``on_speech_start`` / ``on_utterance`` from the VAD and
calls ``tick`` regularly. All methods run on the single voice-loop thread.
"""

from __future__ import annotations

import enum
import logging
import time
from typing import Any, Callable, Iterator, Protocol

from jarvis.settings.schema import VoiceSettings
from jarvis.voice.text import (SentenceSplitter, find_wake_word, is_noise_transcript, is_stop_phrase,
                               looks_unfinished)
from jarvis.voice.wakeword import Transcriber, WakeDetector

log = logging.getLogger(__name__)

CONTINUATION_WAIT_S = 2.5   # how long to wait for the rest of an unfinished phrase
MAX_HOLDS = 3               # never wait forever on a stream of fragments


class VoiceState(str, enum.Enum):
    OFF = "off"
    SLEEP = "sleep"
    ACTIVE = "active"          # awake, listening for the next command
    PROCESSING = "processing"  # recognising / thinking
    SPEAKING = "speaking"


class Speaker(Protocol):
    def say(self, text: str) -> None: ...          # queue a sentence
    def wait_done(self) -> None: ...               # block until everything queued is spoken
    def stop(self) -> None: ...                    # interrupt speech


Responder = Callable[[str], Iterator[str]]          # user text -> streamed answer text
Listener = Callable[[str, dict[str, Any]], None]


class VoiceSession:
    def __init__(self, settings: VoiceSettings, wake: WakeDetector, stt: Transcriber, speaker: Speaker,
                 responder: Responder, clock: Callable[[], float] = time.monotonic,
                 listener: Listener | None = None) -> None:
        self.settings = settings
        self.wake = wake
        self.stt = stt
        self.speaker = speaker
        self.responder = responder
        self.clock = clock
        self.listener = listener or (lambda _n, _d: None)
        self.state = VoiceState.OFF
        self.deadline: float | None = None
        self.pending: str = ""                 # start of a phrase the user has not finished yet
        self.pending_deadline: float | None = None
        self._holds = 0

    # ------------------------------------------------------------ plumbing
    def _emit(self, name: str, **data: Any) -> None:
        try:
            self.listener(name, data)
        except Exception:  # noqa: BLE001
            log.exception("voice listener failed")

    def _set(self, state: VoiceState) -> None:
        if state is not self.state:
            log.info("Voice: %s -> %s", self.state.value, state.value)
            self.state = state
            self._emit("state", state=state.value)

    def _arm_timer(self) -> None:
        self.deadline = self.clock() + self.settings.idle_timeout_seconds

    def _speak_and_wait(self, text: str) -> None:
        if not text:
            return
        self._set(VoiceState.SPEAKING)
        self.speaker.say(text)
        self.speaker.wait_done()

    # ------------------------------------------------------------- control
    def start(self) -> None:
        self.deadline = None
        self._set(VoiceState.SLEEP)

    def stop(self) -> None:
        self.speaker.stop()
        self.deadline = None
        self._set(VoiceState.OFF)

    def activate(self, greet: bool = True) -> None:
        """Wake up (wake word, mic button or hotkey)."""
        self._emit("wake")
        if greet:
            self._speak_and_wait(self.settings.activation_phrase)
        self._set(VoiceState.ACTIVE)
        self._arm_timer()

    def deactivate(self, farewell: bool = True) -> None:
        self.deadline = None
        self.pending, self.pending_deadline, self._holds = "", None, 0
        if farewell and self.settings.farewell_phrase:
            self._speak_and_wait(self.settings.farewell_phrase)
        self._set(VoiceState.SLEEP)
        self._emit("sleep")

    # -------------------------------------------------------------- inputs
    def on_speech_start(self) -> None:
        """The user started talking: an active session must not time out now."""
        if self.state is VoiceState.ACTIVE:
            self.deadline = None
            self.pending_deadline = None  # they are continuing the unfinished phrase

    def _hold_or_handle(self, text: str) -> None:
        """Answer now, or wait a little if the phrase is obviously unfinished."""
        if self.pending:
            text = f"{self.pending} {text}".strip()
        if looks_unfinished(text) and self._holds < MAX_HOLDS and not is_stop_phrase(text, self.settings.stop_phrases):
            self._holds += 1
            self.pending = text
            self.pending_deadline = self.clock() + CONTINUATION_WAIT_S
            self.deadline = None
            self._set(VoiceState.ACTIVE)
            self._emit("partial", text=text)
            log.info("Phrase looks unfinished, waiting: %r", text)
            return
        self.pending, self.pending_deadline, self._holds = "", None, 0
        self._emit("heard", text=text, wake=False)
        self._handle_text(text)

    def on_utterance(self, audio: Any) -> None:
        if self.state is VoiceState.SLEEP:
            match = self.wake.check(audio)
            if match is None:
                return
            command = match.remainder.strip()
            if command and not is_noise_transcript(command):
                self.activate(greet=False)
                self._hold_or_handle(command)
            else:
                self._emit("heard", text="", wake=True)
                self.activate(greet=True)
            return
        if self.state is not VoiceState.ACTIVE:
            return  # ignore audio while thinking/speaking (the mic is muted then anyway)
        self._set(VoiceState.PROCESSING)
        text = self.stt.transcribe(audio)
        if is_noise_transcript(text):
            self._set(VoiceState.ACTIVE)
            if self.pending:  # keep waiting for the rest of the phrase
                self.pending_deadline = self.clock() + CONTINUATION_WAIT_S
            else:
                self._arm_timer()
            return
        # "Джарвис, ..." while already awake: drop the wake word.
        match = find_wake_word(text, self.settings.wake_words)
        if match is not None:
            text = match.remainder
            if not text:
                self.pending, self.pending_deadline = "", None
                self._speak_and_wait(self.settings.activation_phrase)
                self._set(VoiceState.ACTIVE)
                self._arm_timer()
                return
        self._hold_or_handle(text)

    def submit_text(self, text: str) -> None:
        """A typed command in an active voice session (GUI)."""
        if self.state in (VoiceState.SLEEP, VoiceState.ACTIVE):
            self.activate(greet=False)
            self._handle_text(text)

    def _handle_text(self, text: str) -> None:
        if is_stop_phrase(text, self.settings.stop_phrases):
            self.deactivate(farewell=True)
            return
        self._set(VoiceState.PROCESSING)
        self._emit("answering", text=text)  # the engine mutes the mic from here (not during recognition)
        splitter = SentenceSplitter()
        spoken = False
        answer: list[str] = []
        for delta in self.responder(text):
            answer.append(delta)
            for sentence in splitter.feed(delta):
                if not spoken:
                    self._set(VoiceState.SPEAKING)
                    spoken = True
                self.speaker.say(sentence)
        for sentence in splitter.flush():
            self._set(VoiceState.SPEAKING)
            self.speaker.say(sentence)
        self.speaker.wait_done()
        self._emit("answered", text="".join(answer))
        if self.state is VoiceState.OFF:  # stopped while answering
            return
        self._set(VoiceState.ACTIVE)
        self._arm_timer()  # idle timer starts after JARVIS finished speaking

    def tick(self, user_speaking: bool = False) -> None:
        if (self.state is VoiceState.ACTIVE and self.pending and not user_speaking
                and self.pending_deadline is not None and self.clock() >= self.pending_deadline):
            text, self.pending, self.pending_deadline, self._holds = self.pending, "", None, 0
            log.info("No continuation, answering: %r", text)
            self._emit("heard", text=text, wake=False)
            self._handle_text(text)
            return
        if self.state is VoiceState.ACTIVE and self.pending:
            return  # waiting for the rest of the phrase: no idle timeout
        if self.state is VoiceState.ACTIVE and self.deadline is not None and not user_speaking:
            if self.clock() >= self.deadline:
                log.info("Idle timeout (%ss) -> sleep", self.settings.idle_timeout_seconds)
                self.deactivate(farewell=self.settings.farewell_on_timeout)
