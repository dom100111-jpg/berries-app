// Portions follow the Jitsi Meet iOS screen-sharing sample architecture.
// Copyright Jitsi Meet contributors. Licensed under Apache-2.0; see
// THIRD_PARTY_NOTICES.md and LICENSE-APACHE-2.0.txt in this target.
import Foundation

final class SocketConnection: NSObject {
    var didOpen: (() -> Void)?
    var didClose: ((Error?) -> Void)?
    var streamHasSpaceAvailable: (() -> Void)?

    private let filePath: String
    private var socketHandle: Int32 = -1
    private var address: sockaddr_un?
    private var inputStream: InputStream?
    private var outputStream: OutputStream?
    private var networkQueue: DispatchQueue?
    private var shouldKeepRunning = false

    init?(filePath: String) {
        self.filePath = filePath
        socketHandle = Darwin.socket(AF_UNIX, SOCK_STREAM, 0)
        guard socketHandle != -1 else { return nil }
    }

    func open() -> Bool {
        guard FileManager.default.fileExists(atPath: filePath), setupAddress(), connectSocket() else {
            return false
        }
        setupStreams()
        inputStream?.open()
        outputStream?.open()
        return true
    }

    func close() {
        unscheduleStreams()
        inputStream?.delegate = nil
        outputStream?.delegate = nil
        inputStream?.close()
        outputStream?.close()
        inputStream = nil
        outputStream = nil
    }

    func writeToStream(buffer: UnsafePointer<UInt8>, maxLength: Int) -> Int {
        outputStream?.write(buffer, maxLength: maxLength) ?? 0
    }
}

extension SocketConnection: StreamDelegate {
    func stream(_ stream: Stream, handle event: Stream.Event) {
        switch event {
        case .openCompleted where stream == outputStream:
            didOpen?()
        case .hasBytesAvailable where stream == inputStream:
            var buffer: UInt8 = 0
            let read = inputStream?.read(&buffer, maxLength: 1)
            if read == 0 && stream.streamStatus == .atEnd {
                close()
                didClose?(nil)
            }
        case .hasSpaceAvailable where stream == outputStream:
            streamHasSpaceAvailable?()
        case .errorOccurred:
            let error = stream.streamError
            close()
            didClose?(error)
        default:
            break
        }
    }
}

private extension SocketConnection {
    func setupAddress() -> Bool {
        var socketAddress = sockaddr_un()
        guard filePath.count < MemoryLayout.size(ofValue: socketAddress.sun_path) else { return false }
        _ = withUnsafeMutablePointer(to: &socketAddress.sun_path.0) { pointer in
            filePath.withCString { strncpy(pointer, $0, filePath.count) }
        }
        address = socketAddress
        return true
    }

    func connectSocket() -> Bool {
        guard var socketAddress = address else { return false }
        let status = withUnsafePointer(to: &socketAddress) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                Darwin.connect(socketHandle, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
            }
        }
        return status == noErr
    }

    func setupStreams() {
        var readStream: Unmanaged<CFReadStream>?
        var writeStream: Unmanaged<CFWriteStream>?
        CFStreamCreatePairWithSocket(kCFAllocatorDefault, socketHandle, &readStream, &writeStream)
        inputStream = readStream?.takeRetainedValue()
        outputStream = writeStream?.takeRetainedValue()
        inputStream?.delegate = self
        outputStream?.delegate = self
        inputStream?.setProperty(kCFBooleanTrue, forKey: Stream.PropertyKey(kCFStreamPropertyShouldCloseNativeSocket as String))
        outputStream?.setProperty(kCFBooleanTrue, forKey: Stream.PropertyKey(kCFStreamPropertyShouldCloseNativeSocket as String))
        scheduleStreams()
    }

    func scheduleStreams() {
        shouldKeepRunning = true
        networkQueue = DispatchQueue.global(qos: .userInitiated)
        networkQueue?.async { [weak self] in
            guard let self else { return }
            self.inputStream?.schedule(in: .current, forMode: .common)
            self.outputStream?.schedule(in: .current, forMode: .common)
            repeat {
                RunLoop.current.run(mode: .default, before: .distantFuture)
            } while self.shouldKeepRunning
        }
    }

    func unscheduleStreams() {
        shouldKeepRunning = false
        inputStream?.remove(from: .current, forMode: .common)
        outputStream?.remove(from: .current, forMode: .common)
    }
}
