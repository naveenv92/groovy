# Groovy for iOS

The iOS app bundles the existing React UI with Capacitor. Swift owns streaming audio, background playback, system media commands, artwork, and progress saving. Browser playback still uses HTML audio and Media Session.

## Build and install

1. Install Xcode and its iOS simulator runtime, then run `npm ci`.
2. Deploy the Worker containing `GET /api/me`'s `accountId` field before using the native app. This is a backward-compatible API addition and needs no migration. The app reports an update-required error when the server lacks it.
3. Run `npm run ios:sync` to build and copy the web UI into the iOS project.
4. Run `npm run ios:open`. Select the **Groovy** scheme, your iPhone, and your own signing team under the App target's Signing & Capabilities. The bundle identifier is `com.naveenv92.groovy`; change it if your team cannot provision it.
5. Enable Developer Mode on the phone if Xcode requests it, then build and run. A free Personal Team's provisioning expires after seven days; reinstall through Xcode to renew it.

The app connects to `https://groovy.naveen-venkatesan.workers.dev`. It uses the existing password-only accounts. The native API transport restricts requests to that backend, supplies its expected Origin header, stores its session in Keychain, and never sends credentials to audio/artwork publishers. Browser cookie and origin protections are unchanged.

The UI is bundled, not remotely updated: after UI changes, run `npm run ios:sync` and reinstall. Swift changes require an Xcode build. No signing team or developer account is checked into the project.

Swipe right from the left screen edge to go back from a podcast, episode, or unavailable-feed page. The page follows your finger, revealing the previous page underneath; releasing a short swipe returns it to its starting position. Episode details return to their episode list or listening history. The gesture is disabled on the main tabs and while settings or the full player are open.

In the full player, swipe down to collapse it with the existing player animation. Sliders keep their normal gestures; if the player content is scrolled, scroll back to the top before swiping to dismiss.

## Playback and progress

- One `AVPlayer` handles streaming, pitch-preserving speed, background audio, interruption recovery, and route disconnections. Unplugging headphones or disconnecting Bluetooth pauses playback.
- Native remote commands support play, pause, toggle, seek, and configurable skip intervals. Previous/next also map to skips. Artwork is decoded by iOS and supplied as native Now Playing artwork; its availability in a particular car still requires hardware testing.
- Swift writes progress every ten seconds during playback and on pause, seek completion, episode changes, and completion. The latest unsynced snapshot per account/episode is retained in app-private preferences. Failed writes retry during playback or on foreground entry.
- Entering the background also saves a fresh snapshot. Each native progress request uses a short iOS background task so pausing or completing audio does not immediately suspend the final save. Failed automatic saves display a sync error when the UI is active. Force-quitting can still interrupt a request; the saved queue retries when the app next runs.
- Writes are serialized, and an older response cannot remove a newer queued snapshot. Pending writes flush before account refresh. Cross-device conflicts retain the existing last-successful-write behavior.
- Mark played/unplayed enters the same queue and waits for server confirmation before updating the UI. Failed saves show an error and remain queued for retry. Marking the current episode stops its playback.
- Sign-out first attempts to flush progress; if records remain, it asks for confirmation before discarding them. Expired authentication preserves account-isolated snapshots for the same account's next login.
- Opening or foregrounding the native app fetches account progress again. A paused player adopts the latest server episode and position, including browser changes; actively playing or unsynced local playback is preserved. Passive restoration seeks do not create progress writes, and an unchanged paused player does not resave its old position when backgrounded. A cold launch restores unfinished server progress paused; zero-progress and completed episodes do not restore. Force-quitting stops playback.

This version does not download episodes or cache the library for offline use. Bundled UI can launch offline, but account data and streaming need connectivity. It does not provide a CarPlay browsing interface.

## Verification

Run `npm test`, `npm run test:native-progress`, and `npm run ios:sync`. The native progress checks run with Swift on the Mac without a simulator. For native tests:

```
xcodebuild -project ios/App/App.xcodeproj -scheme Groovy \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro' \
  CODE_SIGNING_ALLOWED=NO test
```

On the real phone, verify left-edge swipe back (including short/cancelled swipes and vertical scrolling), login, settings (including podcast speed overrides), play/pause, scrubbing, replay, completion, mark played/unplayed, and progress after relaunch. Verify screen lock, ten minutes of background playback, incoming calls, manual pause during interruptions, Bluetooth disconnect/reconnect, and network loss/recovery. Sign out and sign into another account to check isolation.

In the Rivian, verify steering-wheel play/pause and skip, lock-screen controls, title/artwork changes across episodes, and reconnection while paused and playing. Simulator tests cannot establish Bluetooth interoperability.

## Refresh development signing

Quit Xcode completely, then run `npm run ios:refresh-signing`. The command removes only Groovy's matching cached development profiles and reopens the project. Select your iPhone and press Cmd+R with automatic signing enabled and internet available. Apple controls profile issuance and expiration; confirm the new expiration date if needed.

Cleanup must happen before opening Xcode: a scheme pre-build action is too late because Xcode can already have selected the profile as a build input. The script refuses to run while Xcode is open and reads the App target's Debug signing settings directly without launching Xcode. Both current and older profile caches are checked. Other apps, teams, wildcard profiles, and distribution profiles are preserved; the installed app and certificates are never removed.

If you see a missing provisioning-profile build input after an older version's pre-action ran, quit Xcode, run the refresh command, then use Product → Clean Build Folder (Shift+Cmd+K) and build again. Do not delete Groovy from your phone.

Run the isolated cleanup tests with `python3 -B -m unittest discover -s tests -p provisioning_test.py`.

## Saved episodes and queue

My Library includes Favorites, Save for Later, and Queue under “Your episodes.” Episode rows, details, and the expanded player have controls for these lists. Lists are stored per account; removing an entry leaves listening progress untouched. Queue entries play in order, with “Play next” to move an entry to the front. Starting a queued episode manually removes it from the queue.

Queue advancement is handled by Swift on iOS so it can run while the UI is backgrounded. Streaming and fetching the next queue entry require connectivity. A dequeued episode that cannot load may need to be added again. Test automatic advancement on a real phone with the screen locked.

Apply `migrations/0006_episode_lists.sql` locally and remotely before deploying the updated API. Then rebuild and install the iOS app. No remote migration is run by `ios:sync`.

Collections now fetch 25 episodes per page and search episode titles/podcast names across the full list. Favorites can be grouped by podcast with collapsible headings and counts; grouping is remembered on this device. Saved sorts newest first and Queue always keeps playback order. Podcast groups can continue on the next page. Account refreshes fetch only collection membership IDs for the updated UI; older clients retain the full-list response. No database migration is required for pagination. Deploy the API before installing the updated iOS build.

## Shared discovery cache

Apply `0007_discovery_cache.sql` before deploying the shared discovery cache. Each US category has one D1 cache entry with a 24-hour TTL. An authenticated account can acquire a two-minute refresh lease; only that account and token can upload the refreshed results. The client displays successful provider results immediately and uploads them in the background. Cached results are shared between accounts. Stale results remain available during refresh or provider failures. If a client closes before uploading, its lease expires and another client can retry. Cold-cache requests wait briefly for a refresh and offer retry if it is still running. Payload validation checks structure and public URLs; rankings remain client-supplied and aren't independently verified by the Worker.
