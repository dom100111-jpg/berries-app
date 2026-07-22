// Portions follow the Jitsi Meet iOS screen-sharing sample architecture.
// Copyright Jitsi Meet contributors. Licensed under Apache-2.0; see
// THIRD_PARTY_NOTICES.md and LICENSE-APACHE-2.0.txt in this target.
import Foundation

enum DarwinNotification: String {
    case broadcastStarted = "iOS_BroadcastStarted"
    case broadcastStopped = "iOS_BroadcastStopped"
}

final class DarwinNotificationCenter {
    static let shared = DarwinNotificationCenter()
    private let notificationCenter = CFNotificationCenterGetDarwinNotifyCenter()

    func postNotification(_ name: DarwinNotification) {
        CFNotificationCenterPostNotification(
            notificationCenter,
            CFNotificationName(rawValue: name.rawValue as CFString),
            nil,
            nil,
            true
        )
    }
}
