#!/usr/bin/env bash
# Generates the synthetic test media used by the e2e scripts into $1 (default ./e2e-media).
set -euo pipefail
OUT="${1:-e2e-media}"; mkdir -p "$OUT"; cd "$OUT"
ffmpeg -v error -y -f lavfi -i testsrc2=s=1280x720:r=30:d=8 -f lavfi -i sine=f=440:d=8 -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest clipA.mp4
ffmpeg -v error -y -f lavfi -i mandelbrot=s=1280x720:r=30 -f lavfi -i sine=f=660:d=6 -t 6 -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest clipB.mp4
ffmpeg -v error -y -f lavfi -i "color=c=green:s=640x360,drawbox=x=220:y=100:w=200:h=160:color=red:t=fill" -frames:v 1 green.png
# speech sample (public domain JFK quote, from the transformers.js docs dataset)
[ -f jfk.wav ] || curl -sSL -o jfk.wav https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/jfk.wav
ffmpeg -v error -y -f lavfi -i color=c=0x334455:s=1280x720:d=11 -i jfk.wav -shortest -c:v libx264 -pix_fmt yuv420p -c:a aac speech.mp4
# two scenes, with a 1.5 s silence in the audio
ffmpeg -v error -y -i clipA.mp4 -i clipB.mp4 -filter_complex "[0:v]trim=0:3,setpts=PTS-STARTPTS[a];[1:v]trim=0:3,setpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=1[v];sine=f=300:d=6,volume='if(between(t,2,3.5),0,1)':eval=frame[au]" -map "[v]" -map "[au]" -c:v libx264 -pix_fmt yuv420p -c:a aac scenes.mp4
# a flat "subject" moving right (reframe / background removal)
ffmpeg -v error -y -f lavfi -i "color=c=0x1d6f42:s=640x360:d=4,format=yuv420p[bg];color=c=0xffcc88:s=120x240:d=4[p];[bg][p]overlay=x='100+t*80':y=80" -c:v libx264 -pix_fmt yuv420p person.mp4
# a textured patch on a known path: centre = (160+80t, 180+30t) (motion tracking ground truth)
ffmpeg -v error -y -f lavfi -i "mandelbrot=s=640x360:end_pts=1,trim=end_frame=1,loop=loop=-1:size=1,fps=25,trim=duration=4,setpts=N/25/TB" -f lavfi -i "testsrc=s=80x80:r=25:d=4" -filter_complex "[0:v][1:v]overlay=x='120+t*80':y='140+t*30'[v]" -map "[v]" -c:v libx264 -pix_fmt yuv420p -t 4 moving.mp4
echo "media in $PWD"
