/// Protocol constants shared with the Windows host
/// (Shared/RemoteDesk.Shared/Constants/ProtocolConstants.cs).
abstract final class Protocol {
  static const int version = 1;
  static const String mdnsServiceType = '_remotedesk._tcp';
  static const int defaultLocalPort = 47800;
  static const String webSocketPath = '/ws';
  static const String controlChannelLabel = 'control';
  static const int maxMessageBytes = 64 * 1024;
  static const int maxTextInputLength = 2048;
  static const String authPrefix = 'RemoteDesk-v1-auth';
  static const String signalingPrefix = 'RemoteDesk-v1-signal';
  static const String sasPrefix = 'RemoteDesk-v1-sas';
  static const Duration pairingTimeout = Duration(seconds: 60);
  static const Duration authTimeout = Duration(seconds: 90);
}
