import Foundation
import Capacitor
import Security
import UIKit

final class GroovyViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        let plugin=GroovyPlugin()
        let gesture=UIScreenEdgePanGestureRecognizer(target:plugin,action:#selector(GroovyPlugin.swipeBack(_:)))
        gesture.edges = .left
        gesture.maximumNumberOfTouches=1
        gesture.isEnabled=false
        gesture.delegate=plugin
        view.addGestureRecognizer(gesture)
        plugin.backGesture=gesture
        bridge?.registerPluginInstance(plugin)
    }
}

@objc(GroovyPlugin)
final class GroovyPlugin: CAPPlugin, CAPBridgedPlugin, URLSessionTaskDelegate, UIGestureRecognizerDelegate {
    let identifier = "GroovyPlugin"
    let jsName = "Groovy"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "setBackEnabled", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "command", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "snapshot", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "pendingProgress", returnType: CAPPluginReturnPromise)].compactMap{$0}
    weak var backGesture:UIScreenEdgePanGestureRecognizer?
    private var backEnabled=false
    @objc func setBackEnabled(_ call:CAPPluginCall) {
        DispatchQueue.main.async {
            self.backEnabled=call.getBool("enabled") ?? false
            if let gesture=self.backGesture,gesture.state != .began && gesture.state != .changed {gesture.isEnabled=self.backEnabled}
            call.resolve()
        }
    }
    static func shouldGoBack(translation:CGPoint,velocity:CGPoint,width:CGFloat)->Bool {
        translation.x>abs(translation.y) && (translation.x>max(64,width*0.18) || (translation.x>15 && velocity.x>500))
    }
    func gestureRecognizerShouldBegin(_ gestureRecognizer:UIGestureRecognizer)->Bool {
        guard let gesture=gestureRecognizer as? UIScreenEdgePanGestureRecognizer else{return false}
        let velocity=gesture.velocity(in:gesture.view)
        return velocity.x>abs(velocity.y)
    }
    @objc func swipeBack(_ gesture:UIScreenEdgePanGestureRecognizer) {
        guard let view=gesture.view else{return}
        let progress=min(1,max(0,gesture.translation(in:view).x/max(1,view.bounds.width)))
        switch gesture.state {
        case .began: notifyListeners("backSwipe",data:["phase":"start","progress":progress])
        case .changed: notifyListeners("backSwipe",data:["phase":"move","progress":progress])
        case .ended,.cancelled,.failed:
            let committed=gesture.state == .ended && Self.shouldGoBack(translation:gesture.translation(in:view),velocity:gesture.velocity(in:view),width:view.bounds.width)
            notifyListeners("backSwipe",data:["phase":"end","progress":progress,"committed":committed])
            gesture.isEnabled=backEnabled
        default: break
        }
    }
    private var account:String? {get{UserDefaults.standard.string(forKey:"groovy.account")} set{UserDefaults.standard.set(newValue,forKey:"groovy.account")}}
    private lazy var outbox=ProgressOutbox(defaults:.standard,account:{[weak self] in self?.account},send:{[weak self] snapshot,completion in
        guard let self else{completion(false);return}
        guard let token=self.credential() else{self.notifyListeners("progressSyncError",data:["message":"Please sign in again to sync listening progress."]);completion(false);return}
        var request=URLRequest(url:URL(string:self.origin+"/api/progress")!);request.httpMethod="PUT"
        request.setValue(self.origin,forHTTPHeaderField:"Origin");request.setValue("application/json",forHTTPHeaderField:"Content-Type");request.setValue("session="+token,forHTTPHeaderField:"Cookie")
        do{request.httpBody=try JSONSerialization.data(withJSONObject:snapshot)}catch{completion(false);return}
        var backgroundTask:UIBackgroundTaskIdentifier = .invalid
        var networkTask:URLSessionDataTask?
        let endBackgroundTask={
            if backgroundTask != .invalid {UIApplication.shared.endBackgroundTask(backgroundTask);backgroundTask = .invalid}
        }
        backgroundTask=UIApplication.shared.beginBackgroundTask(withName:"Sync listening progress") {networkTask?.cancel();endBackgroundTask()}
        networkTask=self.session.dataTask(with:request){data,response,error in DispatchQueue.main.async {
            endBackgroundTask()
            let success=(response as? HTTPURLResponse)?.statusCode==200
            if !success {
                let serverError=data.flatMap{try? JSONSerialization.jsonObject(with:$0) as? [String:Any]}?["error"] as? String
                self.notifyListeners("progressSyncError",data:["message":serverError ?? error?.localizedDescription ?? "Server rejected the progress update."])
            }
            completion(success)
        }}
        networkTask?.resume()
    })
    override func load(){
        NativeAudio.shared.emit = {[weak self] state in self?.notifyListeners("state",data:state)}
        NativeAudio.shared.save = {[weak self] snapshot in self?.enqueue(snapshot)}
        NativeAudio.shared.didEnd = {[weak self] in self?.advanceQueue()}
        NotificationCenter.default.addObserver(forName:UIApplication.didBecomeActiveNotification,object:nil,queue:.main){[weak self] _ in self?.outbox.flush();NativeAudio.shared.publish();self?.notifyListeners("foreground",data:[:])}
    }
    private var queueAdvancing=false
    private func advanceQueue() {
        guard !queueAdvancing,let token=credential(),let owner=account else{return}
        queueAdvancing=true
        var request=URLRequest(url:URL(string:origin+"/api/queue/next")!)
        request.httpMethod="POST";request.httpBody=Data("{}".utf8)
        request.setValue(origin,forHTTPHeaderField:"Origin")
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.setValue("session="+token,forHTTPHeaderField:"Cookie")
        var background:UIBackgroundTaskIdentifier = .invalid
        background=UIApplication.shared.beginBackgroundTask(withName:"Play next queued episode"){}
        session.dataTask(with:request){[weak self] data,response,error in DispatchQueue.main.async {
            defer{if background != .invalid{UIApplication.shared.endBackgroundTask(background)}}
            guard let self else{return}
            self.queueAdvancing=false
            guard self.account==owner,NativeAudio.shared.id.isEmpty else{return}
            do {
                guard error==nil,(response as? HTTPURLResponse)?.statusCode==200,let data,
                      let result=try JSONSerialization.jsonObject(with:data) as? [String:Any] else{throw NSError(domain:"Queue",code:1)}
                guard let item=result["playback"] as? [String:Any] else{return}
                let audio=NativeAudio.shared
                audio.speed=(result["speed"] as? NSNumber)?.floatValue ?? 1
                try audio.load(item,back:result["skipBack"] as? Double ?? 15,forward:result["skipForward"] as? Double ?? 30,position:result["position"] as? Double ?? 0)
                try audio.play()
                self.notifyListeners("state",data:["id":audio.id,"item":item,"position":result["position"] ?? 0,"duration":0,"paused":false,"ended":false,"buffering":true,"speed":audio.speed])
            }catch{self.notifyListeners("queueError",data:["message":"The next queued episode could not start. Check your connection and try again."],retainUntilConsumed:true)}
        }}.resume()
    }
    @objc func pendingProgress(_ call:CAPPluginCall){outbox.flush{_ in call.resolve(["count":self.outbox.count])}}
    @objc func snapshot(_ call:CAPPluginCall){
        let audio=NativeAudio.shared
        call.resolve(["item":audio.id.isEmpty ? NSNull():audio.item,"position":audio.player.currentTime().seconds.isFinite ? audio.player.currentTime().seconds:0,"playing":audio.player.rate>0,"unsynced":outbox.hasPendingForCurrentAccount || audio.hasLocalChanges || audio.restoring])
    }
    private func enqueue(_ snapshot:[String:Any]) {
        if outbox.enqueue(snapshot){outbox.flush()}
        else{notifyListeners("progressSyncError",data:["message":"No account is available for saving listening progress."])}
    }
    private let origin = "https://groovy.naveen-venkatesan.workers.dev"
    private var key: [String: Any] { [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"com.naveenv92.groovy",kSecAttrAccount as String:"session"] }
    private lazy var session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpShouldSetCookies = false
        return URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
    }()
    private func credential() -> String? {
        var query=key; query[kSecReturnData as String]=true
        var value:CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary,&value)==errSecSuccess, let data=value as? Data else { return nil }
        return String(data:data,encoding:.utf8)
    }
    private func store(_ token:String?) throws {
        let deleted=SecItemDelete(key as CFDictionary)
        guard deleted==errSecSuccess || deleted==errSecItemNotFound else { throw NSError(domain:"Keychain",code:Int(deleted)) }
        if let token {
            var query=key; query[kSecValueData as String]=Data(token.utf8)
            query[kSecAttrAccessible as String]=kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            let status=SecItemAdd(query as CFDictionary,nil)
            guard status==errSecSuccess else { throw NSError(domain:"Keychain",code:Int(status)) }
        }
    }
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping(URLRequest?)->Void) { completionHandler(nil) }
    @objc func request(_ call:CAPPluginCall) {
        if call.getString("path")?.components(separatedBy:"?").first=="me" {outbox.flush{_ in self.performRequest(call)}}else{performRequest(call)}
    }
    private func performRequest(_ call:CAPPluginCall) {
        guard let path=call.getString("path"),let method=call.getString("method"),["GET","POST","PUT","DELETE"].contains(method),let url=URL(string:origin+"/api/"+path),url.scheme=="https",url.host=="groovy.naveen-venkatesan.workers.dev",url.path.hasPrefix("/api/"),!path.contains(".."),!path.hasPrefix("/") else { call.reject("Invalid API request.");return }
        if path=="progress",method=="PUT",let data=call.getObject("data") {
            guard outbox.enqueue(data) else{call.reject("Please sign in before saving progress.");return}
            // Stop native snapshots before they can overwrite an explicit played/unplayed change.
            let markedID=data["id"] as? String
            if markedID == NativeAudio.shared.id {NativeAudio.shared.suppressSaving=true;NativeAudio.shared.pause();NativeAudio.shared.hasLocalChanges=false}
            outbox.flush{success in
                if success{call.resolve(["status":200,"data":["ok":true]])}
                else{if markedID == NativeAudio.shared.id {NativeAudio.shared.suppressSaving=false};call.reject("Could not sync episode status. The change is kept on this device and will retry when connected.")}
            }
            return
        }
        if path=="logout" {NativeAudio.shared.pause();if outbox.count>0 && call.getObject("data")?["discardPending"] as? Bool != true {call.reject("Progress is still waiting to sync. Please retry sign out when connected.");outbox.flush();return}}
        var request=URLRequest(url:url); request.httpMethod=method
        request.setValue(origin,forHTTPHeaderField:"Origin")
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        if let token=credential() {request.setValue("session="+token,forHTTPHeaderField:"Cookie")}
        do {if let data=call.getObject("data") {request.httpBody=try JSONSerialization.data(withJSONObject:data)}} catch {call.reject("Invalid request body.");return}
        session.dataTask(with:request){data,response,error in
            guard error==nil,let response=response as? HTTPURLResponse,let data else {call.reject("Could not connect to Groovy.");return}
            do {
                if path=="logout" && response.statusCode==200 || response.statusCode==401 {try self.store(nil)}
                if path=="login",response.statusCode==200 {
                    let fields=response.allHeaderFields.reduce(into:[String:String]()){result,item in result[String(describing:item.key)]=String(describing:item.value)}
                    guard let cookie=HTTPCookie.cookies(withResponseHeaderFields:fields,for:url).first(where:{$0.name=="session"}) else {call.reject("Missing login session.");return}
                    try self.store(cookie.value)
                }
                let result=try JSONSerialization.jsonObject(with:data)
                if path.components(separatedBy:"?").first=="me",response.statusCode==200,(result as? [String:Any])?["accountId"] as? String == nil {call.reject("Update the Groovy server before using the native app.");return}
                if path.components(separatedBy:"?").first=="me",response.statusCode==200,let value=result as? [String:Any],let account=value["accountId"] as? String {
                    DispatchQueue.main.async {self.account=account;self.outbox.flush()}
                }
                if path=="logout",response.statusCode==200 {DispatchQueue.main.async{self.account=nil;self.outbox.clear();NativeAudio.shared.player.pause();NativeAudio.shared.id="";MPNowPlayingInfoCenter.default().nowPlayingInfo=nil}}
                call.resolve(["status":response.statusCode,"data":result])
            } catch {call.reject("Could not process the API response.",nil,error)}
        }.resume()
    }
}

import AVFoundation
import MediaPlayer

final class NativeAudio {
    static let shared = NativeAudio()
    let player=AVPlayer()
    var item:[String:Any] = [:]
    var id="",speed:Float=1,back:Double=15,forward:Double=30
    var save:(([String:Any])->Void)?
    var suppressSaving=false
    var hasLocalChanges=false
    var restoring=false
    var wasPaused=true
    var lastSaved=Date.distantPast
    var didEnd:(()->Void)?
    var emit:(([String:Any])->Void)?
    var itemObservations:[NSKeyValueObservation]=[]
    private var timeObserver:Any?
    var observation:NSKeyValueObservation?
    var interrupted=false
    init(){
        timeObserver=player.addPeriodicTimeObserver(forInterval:CMTime(seconds:1,preferredTimescale:600),queue:.main){[weak self] _ in self?.publish()}
        observation=player.observe(\.timeControlStatus,options:[.new]){[weak self] _,_ in DispatchQueue.main.async{self?.publish()}}
        NotificationCenter.default.addObserver(forName:.AVPlayerItemDidPlayToEndTime,object:nil,queue:.main){[weak self] notification in
            guard let self,notification.object as? AVPlayerItem === self.player.currentItem else{return}
            self.publish(ended:true)
            self.didEnd?()
        }
        NotificationCenter.default.addObserver(forName:AVAudioSession.routeChangeNotification,object:nil,queue:.main){[weak self] notification in
            if notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {self?.pause()}
        }
        NotificationCenter.default.addObserver(forName:AVAudioSession.interruptionNotification,object:nil,queue:.main){[weak self] notification in
            guard let self,let type=notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt else{return}
            if type==AVAudioSession.InterruptionType.began.rawValue{self.interrupted=self.player.rate>0;self.player.pause()}
            else {let options=notification.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0;if self.interrupted && AVAudioSession.InterruptionOptions(rawValue:options).contains(.shouldResume){try? self.play()};self.interrupted=false}
        }
        let commands=MPRemoteCommandCenter.shared()
        commands.playCommand.addTarget{[weak self] _ in do{try self?.play();return .success}catch{return .commandFailed}}
        commands.pauseCommand.addTarget{[weak self] _ in self?.pause();return .success}
        commands.togglePlayPauseCommand.addTarget{[weak self] _ in guard let self else{return .commandFailed};if self.player.rate>0{self.pause()}else{try? self.play()};return .success}
        commands.skipBackwardCommand.addTarget{[weak self] _ in self?.skip(-1);return .success}
        commands.skipForwardCommand.addTarget{[weak self] _ in self?.skip(1);return .success}
        commands.previousTrackCommand.addTarget{[weak self] _ in self?.skip(-1);return .success}
        commands.nextTrackCommand.addTarget{[weak self] _ in self?.skip(1);return .success}
        commands.changePlaybackPositionCommand.addTarget{[weak self] event in guard let event=event as? MPChangePlaybackPositionCommandEvent else{return .commandFailed};self?.seek(event.positionTime);return .success}
    }
    deinit{if let timeObserver{player.removeTimeObserver(timeObserver)}}
    func pause(){interrupted=false;let active=player.timeControlStatus != .paused;player.pause();if active{hasLocalChanges=true;publish(saveNow:true)}}
    func play() throws {
        guard player.currentItem != nil,!suppressSaving else{return}
        try AVAudioSession.sharedInstance().setCategory(.playback,mode:.spokenAudio)
        try AVAudioSession.sharedInstance().setActive(true)
        hasLocalChanges=true
        player.playImmediately(atRate:speed)
    }
    func seek(_ value:Double){guard value.isFinite else{return};hasLocalChanges=true;let duration=player.currentItem?.duration.seconds ?? .infinity;player.seek(to:CMTime(seconds:max(0,min(value,duration.isFinite ? duration : value)),preferredTimescale:600)){_ in self.publish(saveNow:true)}}
    func skip(_ direction:Double){seek(player.currentTime().seconds+direction*(direction<0 ? back:forward))}
    func publish(ended:Bool=false,saveNow:Bool=false){
        guard !id.isEmpty,!restoring else{return}
        if player.rate>0 {hasLocalChanges=true}
        let position=player.currentTime().seconds,duration=player.currentItem?.duration.seconds ?? 0
        let state:[String:Any] = ["id":id,"position":position.isFinite ? position:0,"duration":duration.isFinite ? duration:0,"paused":player.rate==0,"ended":ended,"buffering":player.timeControlStatus == .waitingToPlayAtSpecifiedRate,"error":player.currentItem?.error?.localizedDescription ?? ""]
        emit?(state)
        if !suppressSaving && (hasLocalChanges || ended) && (saveNow || ended || (player.rate==0 && !wasPaused) || (player.rate>0 && Date().timeIntervalSince(lastSaved)>=10)) {
            lastSaved=Date()
            hasLocalChanges=false
            if var episode=item["episode"] as? [String:Any],let podcast=item["podcast"] as? [String:Any] {
                episode["duration"]=duration.isFinite && duration>0 ? duration : episode["duration"]
                episode["description"]="";episode["date"]=""
                save?(["id":id,"position":position.isFinite ? position:0,"completed":ended,"playback":["episode":episode,"podcast":podcast]])
            }
        }
        wasPaused=player.rate==0
        var info=MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
        info[MPNowPlayingInfoPropertyElapsedPlaybackTime]=position.isFinite ? position:0
        info[MPMediaItemPropertyPlaybackDuration]=duration.isFinite ? duration:0
        info[MPNowPlayingInfoPropertyPlaybackRate]=player.rate
        MPNowPlayingInfoCenter.default().nowPlayingInfo=info
        if ended {id="";player.replaceCurrentItem(with:nil);MPNowPlayingInfoCenter.default().nowPlayingInfo=nil;try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)}
    }
    func load(_ value:[String:Any],back:Double,forward:Double,position:Double=0) throws {
        guard let episode=value["episode"] as? [String:Any],let podcast=value["podcast"] as? [String:Any],let id=episode["id"] as? String,let source=episode["audio"] as? String,let url=URL(string:source),["https","http"].contains(url.scheme ?? "") else{throw NSError(domain:"Playback",code:1)}
        publish(saveNow:true);player.pause();suppressSaving=false;hasLocalChanges=false;restoring=position>0 && position.isFinite;self.id=id;item=value;self.back=back;self.forward=forward
        let audio=AVPlayerItem(url:url);audio.audioTimePitchAlgorithm = .timeDomain;player.replaceCurrentItem(with:audio)
        itemObservations=[audio.observe(\.duration,options:[.new]){[weak self] _,_ in DispatchQueue.main.async{self?.publish()}},audio.observe(\.status,options:[.new]){[weak self] _,_ in DispatchQueue.main.async{self?.publish()}}]
        if position>0 && position.isFinite {
            player.seek(to:CMTime(seconds:position,preferredTimescale:600)){[weak self] _ in
                DispatchQueue.main.async{guard let self,self.player.currentItem === audio else{return};self.restoring=false;self.publish()}
            }
        }
        MPRemoteCommandCenter.shared().skipBackwardCommand.preferredIntervals=[NSNumber(value:back)]
        MPRemoteCommandCenter.shared().skipForwardCommand.preferredIntervals=[NSNumber(value:forward)]
        MPNowPlayingInfoCenter.default().nowPlayingInfo=[MPMediaItemPropertyTitle:episode["title"] as? String ?? "",MPMediaItemPropertyArtist:podcast["title"] as? String ?? "",MPMediaItemPropertyAlbumTitle:podcast["title"] as? String ?? ""]
        let art=(episode["artwork"] as? String).flatMap{$0.isEmpty ? nil:$0} ?? podcast["artwork"] as? String ?? ""
        if let url=URL(string:art),url.scheme=="https" {URLSession.shared.dataTask(with:url){data,_,_ in guard let data,let image=UIImage(data:data) else{return};DispatchQueue.main.async{guard self.id==id else{return};var info=MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:];info[MPMediaItemPropertyArtwork]=MPMediaItemArtwork(boundsSize:image.size){_ in image};MPNowPlayingInfoCenter.default().nowPlayingInfo=info}}.resume()}
    }
}

extension GroovyPlugin {
    @objc func command(_ call:CAPPluginCall){
        DispatchQueue.main.async {
            let audio=NativeAudio.shared
            audio.save = {[weak self] snapshot in self?.enqueue(snapshot)}
            audio.emit = {[weak self] state in self?.notifyListeners("state",data:state)}
            do {
                switch call.getString("action") {
                case "load":try audio.load(call.getObject("item") ?? [:],back:call.getDouble("back") ?? 15,forward:call.getDouble("forward") ?? 30,position:call.getDouble("position") ?? 0)
                case "play":try audio.play()
                case "pause":audio.pause()
                case "seek":audio.seek(call.getDouble("position") ?? 0)
                case "settings":
                    let back=call.getDouble("back") ?? 15,forward=call.getDouble("forward") ?? 30
                    guard back>=5 && back<=120 && forward>=5 && forward<=120 else{call.reject("Invalid skips");return}
                    audio.back=back;audio.forward=forward
                    MPRemoteCommandCenter.shared().skipBackwardCommand.preferredIntervals=[NSNumber(value:back)]
                    MPRemoteCommandCenter.shared().skipForwardCommand.preferredIntervals=[NSNumber(value:forward)]
                case "speed":let value=call.getFloat("speed") ?? 1;guard value>=0.5 && value<=2 else{call.reject("Invalid speed");return};audio.speed=value;if audio.player.rate>0{audio.player.rate=value}
                case "stop":audio.id="";audio.hasLocalChanges=false;audio.restoring=false;audio.player.pause();audio.player.replaceCurrentItem(with:nil);MPNowPlayingInfoCenter.default().nowPlayingInfo=nil;try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
                default:call.reject("Unknown playback command");return
                }
                audio.publish();call.resolve()
            }catch{call.reject("Playback failed.",nil,error)}
        }
    }
}
