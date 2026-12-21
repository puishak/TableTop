// v2 placeholder (spec §13). Do not implement in v1.
//
// TODO(v2): a native-messaging host (Node or Python) that adds:
//  - absolute paths and drive letters (capabilities().absolutePaths = true)
//  - the real Recycle Bin on Windows / freedesktop Trash on Linux (realTrash = true, so
//    delete({permanent:false}) becomes valid)
//  - "Open with default app" and "Show in Explorer" (openInOsApp = true)
// TODO(v2): registration: HKCU\Software\Google\Chrome\NativeMessagingHosts\ on Windows,
//  ~/.config/google-chrome/NativeMessagingHosts/ on Linux; needs the "nativeMessaging" permission.
// TODO(v2): native messaging caps message size, so stream large file content through a localhost-only
//  HTTP endpoint with a per-session token, or keep it on the FS Access path.
// TODO(v2): implement FileSystemProvider; the v1 UI keys everything off capabilities().
export {};
