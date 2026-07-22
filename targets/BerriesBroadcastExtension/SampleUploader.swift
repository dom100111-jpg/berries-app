// Portions follow the Jitsi Meet iOS screen-sharing sample architecture.
// Copyright Jitsi Meet contributors. Licensed under Apache-2.0; see
// THIRD_PARTY_NOTICES.md and LICENSE-APACHE-2.0.txt in this target.
import CoreImage
import Foundation
import ReplayKit

final class SampleUploader {
    private static let imageContext = CIContext(options: nil)
    private static let bufferMaxLength = 10_240

    @Atomic private var isReady = false
    private let connection: SocketConnection
    private var dataToSend: Data?
    private var byteIndex = 0
    private let serialQueue = DispatchQueue(label: "com.berries.classroom.broadcast.sample-uploader")

    init(connection: SocketConnection) {
        self.connection = connection
        connection.didOpen = { [weak self] in self?.isReady = true }
        connection.streamHasSpaceAvailable = { [weak self] in
            self?.serialQueue.async {
                if let stillSending = self?.sendDataChunk() {
                    self?.isReady = !stillSending
                }
            }
        }
    }

    @discardableResult
    func send(sample: CMSampleBuffer) -> Bool {
        guard isReady else { return false }
        isReady = false
        dataToSend = prepare(sample: sample)
        byteIndex = 0
        serialQueue.async { [weak self] in _ = self?.sendDataChunk() }
        return true
    }
}

private extension SampleUploader {
    @discardableResult
    func sendDataChunk() -> Bool {
        guard let dataToSend else { return false }
        let bytesLeft = dataToSend.count - byteIndex
        guard bytesLeft > 0 else {
            self.dataToSend = nil
            byteIndex = 0
            return false
        }
        let requestedLength = min(bytesLeft, Self.bufferMaxLength)
        let written = dataToSend[byteIndex..<(byteIndex + requestedLength)].withUnsafeBytes { bytes in
            guard let pointer = bytes.bindMemory(to: UInt8.self).baseAddress else { return 0 }
            return connection.writeToStream(buffer: pointer, maxLength: requestedLength)
        }
        guard written > 0 else { return false }
        byteIndex += written
        if byteIndex >= dataToSend.count {
            self.dataToSend = nil
            byteIndex = 0
            return false
        }
        return true
    }

    func prepare(sample: CMSampleBuffer) -> Data? {
        guard let imageBuffer = CMSampleBufferGetImageBuffer(sample) else { return nil }
        CVPixelBufferLockBaseAddress(imageBuffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(imageBuffer, .readOnly) }
        let scaleFactor = 2
        let width = CVPixelBufferGetWidth(imageBuffer) / scaleFactor
        let height = CVPixelBufferGetHeight(imageBuffer) / scaleFactor
        let orientation = CMGetAttachment(sample, key: RPVideoSampleOrientationKey as CFString, attachmentModeOut: nil)?.uintValue ?? 0
        let image = CIImage(cvPixelBuffer: imageBuffer).transformed(by: CGAffineTransform(scaleX: 0.5, y: 0.5))
        let colorSpace = image.colorSpace ?? CGColorSpaceCreateDeviceRGB()
        let options: [CIImageRepresentationOption: Any] = [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.86]
        guard let messageData = Self.imageContext.jpegRepresentation(of: image, colorSpace: colorSpace, options: options) else { return nil }

        let response = CFHTTPMessageCreateResponse(nil, 200, nil, kCFHTTPVersion1_1).takeRetainedValue()
        CFHTTPMessageSetHeaderFieldValue(response, "Content-Length" as CFString, String(messageData.count) as CFString)
        CFHTTPMessageSetHeaderFieldValue(response, "Buffer-Width" as CFString, String(width) as CFString)
        CFHTTPMessageSetHeaderFieldValue(response, "Buffer-Height" as CFString, String(height) as CFString)
        CFHTTPMessageSetHeaderFieldValue(response, "Buffer-Orientation" as CFString, String(orientation) as CFString)
        CFHTTPMessageSetBody(response, messageData as CFData)
        return CFHTTPMessageCopySerializedMessage(response)?.takeRetainedValue() as Data?
    }
}
