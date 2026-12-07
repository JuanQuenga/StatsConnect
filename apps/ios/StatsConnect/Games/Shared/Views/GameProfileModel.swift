import Foundation
import Observation

@MainActor
@Observable
final class GameProfileModel {
    private struct CacheEntry {
        let brawl: BrawlProfilePayload?
        let clash: ClashProfilePayload?
        let storedAt: Date
    }

    private static var cache: [String: CacheEntry] = [:]
    private static let cacheTTL: TimeInterval = 120
    private static let maxCacheEntries = 50

    let game: GameID
    let displayTag: String

    private(set) var brawlPayload: BrawlProfilePayload?
    private(set) var clashPayload: ClashProfilePayload?
    private(set) var isLoading = false
    private(set) var errorMessage: String?

    private let playerTag: PlayerTag?
    private let brawlClient: BrawlStarsClient
    private let clashClient: ClashRoyaleClient
    @ObservationIgnored
    private var hasAttemptedLoad = false

    private var cacheKey: String? {
        playerTag.map { "\(game.rawValue):\($0.rawValue)" }
    }

    private static func storeCacheEntry(_ entry: CacheEntry, forKey key: String) {
        let now = Date()
        cache = cache.filter { now.timeIntervalSince($0.value.storedAt) < cacheTTL }
        cache[key] = entry
        if cache.count > maxCacheEntries,
           let oldestKey = cache.min(by: { $0.value.storedAt < $1.value.storedAt })?.key {
            cache.removeValue(forKey: oldestKey)
        }
    }

    init(game: GameID, playerTag: String) {
        self.game = game
        let normalizedTag = try? PlayerTag(playerTag)
        self.playerTag = normalizedTag
        self.displayTag = normalizedTag?.rawValue ?? playerTag.trimmingCharacters(in: .whitespacesAndNewlines)
        self.brawlClient = BrawlStarsClient()
        self.clashClient = ClashRoyaleClient()
    }

    func loadIfNeeded() async {
        guard !hasAttemptedLoad, !isLoading else {
            return
        }
        if let key = cacheKey,
           let entry = Self.cache[key],
           Date().timeIntervalSince(entry.storedAt) < Self.cacheTTL {
            brawlPayload = entry.brawl
            clashPayload = entry.clash
            errorMessage = nil
            hasAttemptedLoad = true
            return
        }
        await refresh()
    }

    func refresh() async {
        guard !isLoading else {
            return
        }

        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        guard let playerTag else {
            errorMessage = "That player tag doesn’t look right. Return to lookup and check the tag."
            hasAttemptedLoad = true
            return
        }

        do {
            switch game {
            case .brawlStars:
                let payload = try await brawlClient.profile(tag: playerTag)
                try Task.checkCancellation()
                brawlPayload = payload
            case .clashRoyale:
                let payload = try await clashClient.profile(tag: playerTag)
                try Task.checkCancellation()
                clashPayload = payload
            }
            errorMessage = nil
            hasAttemptedLoad = true
            if let key = cacheKey {
                Self.storeCacheEntry(
                    CacheEntry(brawl: brawlPayload, clash: clashPayload, storedAt: Date()),
                    forKey: key
                )
            }
        } catch is CancellationError {
            return
        } catch let error as URLError where error.code == .cancelled {
            return
        } catch {
            guard !Task.isCancelled else {
                return
            }
            errorMessage = error.localizedDescription
            hasAttemptedLoad = true
        }
    }
}
