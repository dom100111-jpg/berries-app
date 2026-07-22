// Portions follow the Jitsi Meet iOS screen-sharing sample architecture.
// Copyright Jitsi Meet contributors. Licensed under Apache-2.0; see
// THIRD_PARTY_NOTICES.md and LICENSE-APACHE-2.0.txt in this target.
import Foundation

@propertyWrapper
struct Atomic<Value> {
    private var value: Value
    private let lock = NSLock()

    init(wrappedValue value: Value) {
        self.value = value
    }

    var wrappedValue: Value {
        get { load() }
        set { store(newValue: newValue) }
    }

    func load() -> Value {
        lock.lock()
        defer { lock.unlock() }
        return value
    }

    mutating func store(newValue: Value) {
        lock.lock()
        defer { lock.unlock() }
        value = newValue
    }
}
