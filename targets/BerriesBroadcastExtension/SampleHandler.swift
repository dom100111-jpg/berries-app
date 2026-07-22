// Portions follow the Jitsi Meet iOS screen-sharing sample architecture.
// Copyright Jitsi Meet contributors. Licensed under Apache-2.0; see
// THIRD_PARTY_NOTICES.md and LICENSE-APACHE-2.0.txt in this target.
import ReplayKit

private enum Constants {
    static let appGroupIdentifier = "group.com.anonymous.berrieswork.screen-share"
}

final class SampleHandler: RPBroadcastSampleHandler {
    private var clientConnection: SocketConnection?
    private var uploader: SampleUploader?
    private var frameCount = 0

    private var socketFilePath: String {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: Constants.appGroupIdentifier)?
            .appendingPathComponent("rtc_SSFD")
            .path ?? ""
    }

    override init() {
        super.init()
        guard let connection = SocketConnection(filePath: socketFilePath) else { return }
        clientConnection = connection
        connection.didClose = { [weak self] error in
            if let error {
                self?.finishBroadcastWithError(error)
            } else {
                let stopped = NSError(
                    domain: RPRecordingErrorDomain,
                    code: 10_001,
                    userInfo: [NSLocalizedDescriptionKey: "Screen sharing stopped"]
                )
                self?.finishBroadcastWithError(stopped)
            }
        }
        uploader = SampleUploader(connection: connection)
    }

    override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
        frameCount = 0
        DarwinNotificationCenter.shared.postNotification(.broadcastStarted)
        openConnection()
    }

    override func broadcastPaused() {}
    override func broadcastResumed() {}

    override func broadcastFinished() {
        DarwinNotificationCenter.shared.postNotification(.broadcastStopped)
        clientConnection?.close()
    }

    override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer, with sampleBufferType: RPSampleBufferType) {
        guard sampleBufferType == .video else { return }
        frameCount += 1
        if frameCount % 3 == 0 { uploader?.send(sample: sampleBuffer) }
    }

    private func openConnection() {
        let queue = DispatchQueue(label: "com.berries.classroom.broadcast.connect-timer")
        let timer = DispatchSource.makeTimerSource(queue: queue)
        timer.schedule(deadline: .now(), repeating: .milliseconds(100), leeway: .milliseconds(500))
        timer.setEventHandler { [weak self] in
            guard self?.clientConnection?.open() == true else { return }
            timer.cancel()
        }
        timer.resume()
    }
}
