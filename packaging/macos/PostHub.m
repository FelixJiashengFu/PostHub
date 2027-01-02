#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static NSString *Text(NSString *english, NSString *chinese) {
    return [NSLocale.preferredLanguages.firstObject hasPrefix:@"zh"] ? chinese : english;
}

@interface PostHub : NSObject <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate,
                               WKDownloadDelegate, NSURLSessionTaskDelegate>
@property(strong) NSWindow *window;
@property(strong) WKWebView *web;
@property(strong) NSProgressIndicator *spinner;
@property(strong) NSURL *base;
@property(strong) NSURLSession *session;
@property(strong) NSTask *server;
@property(strong) NSURL *support;
@property BOOL stopping;
@property BOOL started;
@property BOOL attached;
@property BOOL checking;
@property NSTimeInterval startupDeadline;
@end

@implementation PostHub

- (void)buildMenu {
    NSMenu *bar = [NSMenu new];
    NSMenu * (^section)(NSString *) = ^NSMenu *(NSString *name) {
        NSMenuItem *item = [bar addItemWithTitle:name action:nil keyEquivalent:@""];
        item.submenu = [[NSMenu alloc] initWithTitle:name];
        return item.submenu;
    };
    NSMenu *app = section(@"PostHub");
    [app addItemWithTitle:Text(@"About PostHub", @"关于 PostHub")
                   action:@selector(orderFrontStandardAboutPanel:)
            keyEquivalent:@""];
    [app addItem:NSMenuItem.separatorItem];
    [app addItemWithTitle:Text(@"Hide PostHub", @"隐藏 PostHub") action:@selector(hide:) keyEquivalent:@"h"];
    [app addItemWithTitle:Text(@"Quit PostHub", @"退出 PostHub") action:@selector(terminate:) keyEquivalent:@"q"];

    NSMenu *file = section(Text(@"File", @"文件"));
    [file addItemWithTitle:Text(@"Show Workspace", @"显示工作区")
                    action:@selector(showWorkspace:)
             keyEquivalent:@"1"];
    [file addItemWithTitle:Text(@"Open in Browser", @"在浏览器中打开")
                    action:@selector(inBrowser:)
             keyEquivalent:@"b"];
    [file addItemWithTitle:Text(@"Close Window", @"关闭窗口") action:@selector(performClose:) keyEquivalent:@"w"];
    NSMenu *edit = section(Text(@"Edit", @"编辑"));
    [edit addItemWithTitle:Text(@"Undo", @"撤销") action:@selector(undo:) keyEquivalent:@"z"];
    [edit addItemWithTitle:Text(@"Redo", @"重做") action:@selector(redo:) keyEquivalent:@"Z"];
    [edit addItem:NSMenuItem.separatorItem];
    [edit addItemWithTitle:Text(@"Cut", @"剪切") action:@selector(cut:) keyEquivalent:@"x"];
    [edit addItemWithTitle:Text(@"Copy", @"拷贝") action:@selector(copy:) keyEquivalent:@"c"];
    [edit addItemWithTitle:Text(@"Paste", @"粘贴") action:@selector(paste:) keyEquivalent:@"v"];
    [edit addItemWithTitle:Text(@"Select All", @"全选") action:@selector(selectAll:) keyEquivalent:@"a"];
    NSMenu *window = section(Text(@"Window", @"窗口"));
    [window addItemWithTitle:Text(@"Minimize", @"最小化") action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    [window addItemWithTitle:Text(@"Zoom", @"缩放") action:@selector(performZoom:) keyEquivalent:@""];
    NSApp.windowsMenu = window;
    NSMenu *help = section(Text(@"Help", @"帮助"));
    [help addItemWithTitle:Text(@"PostHub Guide", @"PostHub 使用指南") action:@selector(guide:) keyEquivalent:@""];
    [help addItemWithTitle:Text(@"Check for Updates", @"查看更新")
                    action:@selector(releases:)
             keyEquivalent:@""];
    [help addItemWithTitle:Text(@"Open Configuration Folder", @"打开配置文件夹")
                    action:@selector(configFolder:)
             keyEquivalent:@""];
    NSApp.mainMenu = bar;
}

- (void)showWorkspace:(id)sender {
    [self.window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
}

- (void)inBrowser:(id)sender {
    if (self.attached)
        [NSWorkspace.sharedWorkspace openURL:self.base];
}

- (void)guide:(id)sender {
    [NSWorkspace.sharedWorkspace
        openURL:[NSURL URLWithString:@"https://github.com/FelixJiashengFu/PostHub#readme"]];
}

- (void)releases:(id)sender {
    [NSWorkspace.sharedWorkspace
        openURL:[NSURL URLWithString:@"https://github.com/FelixJiashengFu/PostHub/releases/latest"]];
}

- (void)configFolder:(id)sender {
    if (self.support)
        [NSWorkspace.sharedWorkspace openURL:self.support];
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    [self buildMenu];
    NSRect visible = NSScreen.mainScreen.visibleFrame;
    NSRect size = NSMakeRect(0, 0, MIN(1320, visible.size.width - 40), MIN(900, visible.size.height - 70));
    self.window = [[NSWindow alloc] initWithContentRect:size
                                              styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                                                        NSWindowStyleMaskResizable | NSWindowStyleMaskMiniaturizable
                                                backing:NSBackingStoreBuffered
                                                  defer:NO];
    self.window.title = @"PostHub";
    self.window.delegate = self;
    self.window.releasedWhenClosed = NO;
    self.window.contentMinSize = NSMakeSize(400, 450);
    [self.window center];
    [self.window setFrameAutosaveName:@"PostHubWorkspace"];

    WKWebViewConfiguration *configuration = [WKWebViewConfiguration new];
    self.web = [[WKWebView alloc] initWithFrame:self.window.contentView.bounds configuration:configuration];
    self.web.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [self.web addObserver:self forKeyPath:@"title" options:NSKeyValueObservingOptionNew context:NULL];
    self.web.navigationDelegate = self;
    self.web.UIDelegate = self;
    [self.window.contentView addSubview:self.web];
    self.spinner = [[NSProgressIndicator alloc]
        initWithFrame:NSMakeRect(size.size.width / 2 - 16, size.size.height / 2 - 16, 32, 32)];
    self.spinner.style = NSProgressIndicatorStyleSpinning;
    self.spinner.displayedWhenStopped = NO;
    self.spinner.autoresizingMask = NSViewMinXMargin | NSViewMaxXMargin | NSViewMinYMargin | NSViewMaxYMargin;
    [self.window.contentView addSubview:self.spinner];
    [self.spinner startAnimation:nil];
    [self.window makeKeyAndOrderFront:nil];

    NSDictionary *env = NSProcessInfo.processInfo.environment;
    NSString *port = env[@"POSTHUB_PORT"] ?: @"4783";
    if ([port rangeOfCharacterFromSet:NSCharacterSet.decimalDigitCharacterSet.invertedSet].location != NSNotFound ||
        port.integerValue < 1 || port.integerValue > 65535) {
        [self fail:Text(@"Invalid POSTHUB_PORT.", @"POSTHUB_PORT 端口无效。")];
        return;
    }
    self.base = [NSURL URLWithString:[NSString stringWithFormat:@"http://127.0.0.1:%ld/", (long)port.integerValue]];
    NSURL *support = [NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory
                                                          inDomains:NSUserDomainMask]
                         .firstObject;
    self.support = [support URLByAppendingPathComponent:@"PostHub" isDirectory:YES];
    NSError *error = nil;
    if (![NSFileManager.defaultManager createDirectoryAtURL:self.support
                                withIntermediateDirectories:YES
                                                 attributes:@{NSFilePosixPermissions : @0700}
                                                      error:&error]) {
        [self fail:error.localizedDescription];
        return;
    }
    NSURLSessionConfiguration *network = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    network.timeoutIntervalForRequest = 1;
    network.timeoutIntervalForResource = 2;
    network.URLCache = nil;
    self.session = [NSURLSession sessionWithConfiguration:network
                                                 delegate:self
                                            delegateQueue:NSOperationQueue.mainQueue];
    self.startupDeadline = NSProcessInfo.processInfo.systemUptime + 90;
    [self check:0];
}

- (void)URLSession:(NSURLSession *)session
                          task:(NSURLSessionTask *)task
    willPerformHTTPRedirection:(NSHTTPURLResponse *)response
                    newRequest:(NSURLRequest *)request
             completionHandler:(void (^)(NSURLRequest *))completionHandler {
    completionHandler(nil);
}

- (void)fail:(NSString *)message {
    if (self.stopping || self.window.attachedSheet)
        return;
    [self.spinner stopAnimation:nil];
    NSAlert *alert = [NSAlert new];
    alert.messageText = Text(@"PostHub could not start", @"PostHub 无法启动");
    alert.informativeText = message;
    [alert addButtonWithTitle:Text(@"Quit", @"退出")];
    [alert beginSheetModalForWindow:self.window
                  completionHandler:^(NSModalResponse response) {
                      [NSApp terminate:nil];
                  }];
}

- (void)launchServer {
    NSURL *app = NSBundle.mainBundle.bundleURL;
    NSTask *task = [NSTask new];
    task.executableURL = [app URLByAppendingPathComponent:@"Contents/Helpers/node"];
    task.arguments = @[ [app URLByAppendingPathComponent:@"Contents/Resources/runtime/server/index.mjs"].path ];
    task.currentDirectoryURL = self.support;
    NSMutableDictionary *env = NSProcessInfo.processInfo.environment.mutableCopy;
    [env removeObjectsForKeys:@[ @"NODE_OPTIONS", @"NODE_PATH" ]];
    env[@"POSTHUB_PORT"] = self.base.port.stringValue;
    task.environment = env;
    task.standardInput = NSFileHandle.fileHandleWithNullDevice;
    task.standardOutput = NSFileHandle.fileHandleWithNullDevice;
    task.standardError = NSFileHandle.fileHandleWithNullDevice;
    __weak PostHub *owner = self;
    task.terminationHandler = ^(NSTask *ended) {
        dispatch_async(dispatch_get_main_queue(), ^{
            PostHub *host = owner;
            if (!host || host.server != ended)
                return;
            host.server = nil;
            if (host.stopping) {
                [NSApp replyToApplicationShouldTerminate:YES];
            } else if (host.attached) {
                host.attached = NO;
                [host fail:Text(@"The local service stopped. Reopen PostHub and check your delivery history.",
                                @"本机服务已停止。请重新打开 PostHub 并检查发布记录。")];
            }
        });
    };
    NSError *error = nil;
    self.started = YES;
    self.server = task;
    if (![task launchAndReturnError:&error]) {
        self.server = nil;
        [self fail:error.localizedDescription];
    }
}

- (void)check:(NSInteger)attempt {
    if (self.stopping || self.window.attachedSheet || self.checking || self.attached)
        return;
    self.checking = YES;
    NSURL *health = [self.base URLByAppendingPathComponent:@"api/health"];
    NSURLSessionDataTask *probe = [self.session
          dataTaskWithURL:health
        completionHandler:^(NSData *body, NSURLResponse *response, NSError *error) {
            self.checking = NO;
            if (self.stopping)
                return;
            if (!error) {
                id info = body.length < 4096 && body.length ? [NSJSONSerialization JSONObjectWithData:body
                                                                                              options:0
                                                                                                error:NULL]
                                                            : nil;
                if ([(NSHTTPURLResponse *)response statusCode] != 200 || ![info isKindOfClass:NSDictionary.class] ||
                    ![info[@"app"] isEqual:@"PostHub"] || ![info[@"ready"] isEqual:@YES] ||
                    ![info[@"version"] isEqual:NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"]]) {
                    [self fail:Text(@"The local port belongs to another app or a different PostHub version. Close "
                                    @"it first.",
                                    @"本机端口已被其他应用或不同版本的 PostHub 占用。请先退出该服务。")];
                    return;
                }
                self.attached = YES;
                [self.web loadRequest:[NSURLRequest requestWithURL:self.base]];
                return;
            }
            if (!self.started && error.code == NSURLErrorCannotConnectToHost)
                [self launchServer];
            if (NSProcessInfo.processInfo.systemUptime >= self.startupDeadline ||
                (self.started && !self.server && attempt > 8)) {
                [self fail:Text(@"Check the local port, the configuration folder and write access to ~/.posthub.",
                                @"请检查本机端口、配置文件夹和 ~/.posthub 的写入权限。")];
                return;
            }
            // First launch may include Rosetta translation of the bundled runtime.
            int64_t delay = attempt < 12 ? 150 : 600;
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, delay * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
                [self check:attempt + 1];
            });
        }];
    [probe resume];
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)sender hasVisibleWindows:(BOOL)flag {
    [self showWorkspace:nil];
    return YES;
}

- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender {
    if (!self.server.running)
        return NSTerminateNow;
    if (!self.stopping) {
        self.stopping = YES;
        [self.server terminate];
    }
    return NSTerminateLater;
}

- (BOOL)applicationSupportsSecureRestorableState:(NSApplication *)app {
    return YES;
}

- (void)observeValueForKeyPath:(NSString *)keyPath
                      ofObject:(id)object
                        change:(NSDictionary *)change
                       context:(void *)context {
    if (object == self.web && [keyPath isEqualToString:@"title"]) {
        self.window.title = ([self local:self.web.URL] && self.web.title.length) ? self.web.title : @"PostHub";
        return;
    }
    [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
}

- (void)applicationWillTerminate:(NSNotification *)note {
    [self.web removeObserver:self forKeyPath:@"title"];
    [self.session invalidateAndCancel];
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    [self.spinner stopAnimation:nil];
}

- (void)webView:(WKWebView *)webView
    didFailProvisionalNavigation:(WKNavigation *)navigation
                       withError:(NSError *)error {
    if (error.code != NSURLErrorCancelled && !self.stopping)
        [self fail:error.localizedDescription];
}

- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
    if (self.attached && !self.stopping)
        [webView loadRequest:[NSURLRequest requestWithURL:self.base]];
}

- (BOOL)local:(NSURL *)url {
    return [url.scheme isEqual:self.base.scheme] && [url.host isEqual:self.base.host] &&
           [url.port isEqual:self.base.port];
}

- (void)webView:(WKWebView *)view
    decidePolicyForNavigationAction:(WKNavigationAction *)action
                    decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    NSURL *url = action.request.URL;
    if ([self local:url]) {
        decide(action.shouldPerformDownload ? WKNavigationActionPolicyDownload : WKNavigationActionPolicyAllow);
        return;
    }
    if ([url.scheme isEqual:@"https"] && [url.host isEqual:@"bsky.social"] && [url.path hasPrefix:@"/oauth/"] &&
        action.targetFrame.isMainFrame) {
        decide(WKNavigationActionPolicyAllow);
        return;
    }
    if ([url.scheme isEqual:@"https"] &&
        (action.navigationType == WKNavigationTypeLinkActivated || !action.targetFrame)) {
        [NSWorkspace.sharedWorkspace openURL:url];
    }
    decide(WKNavigationActionPolicyCancel);
}

- (void)webView:(WKWebView *)view
    decidePolicyForNavigationResponse:(WKNavigationResponse *)response
                      decisionHandler:(void (^)(WKNavigationResponsePolicy))decide {
    NSHTTPURLResponse *http = (NSHTTPURLResponse *)response.response;
    NSString *disposition = [http valueForHTTPHeaderField:@"Content-Disposition"].lowercaseString;
    if ([self local:http.URL] && ([disposition hasPrefix:@"attachment"] || !response.canShowMIMEType)) {
        decide(WKNavigationResponsePolicyDownload);
    } else {
        decide(WKNavigationResponsePolicyAllow);
    }
}

- (void)webView:(WKWebView *)view
     navigationAction:(WKNavigationAction *)action
    didBecomeDownload:(WKDownload *)download {
    download.delegate = self;
}
- (void)webView:(WKWebView *)view
    navigationResponse:(WKNavigationResponse *)response
     didBecomeDownload:(WKDownload *)download {
    download.delegate = self;
}

- (void)download:(WKDownload *)download
    decideDestinationUsingResponse:(NSURLResponse *)response
                 suggestedFilename:(NSString *)filename
                 completionHandler:(void (^)(NSURL *))finish {
    NSSavePanel *panel = NSSavePanel.savePanel;
    panel.nameFieldStringValue = filename.lastPathComponent;
    [panel beginSheetModalForWindow:self.window
                  completionHandler:^(NSModalResponse r) {
                      finish(r == NSModalResponseOK ? panel.URL : nil);
                  }];
}

- (void)download:(WKDownload *)download didFailWithError:(NSError *)error resumeData:(NSData *)data {
    if (error.code != NSURLErrorCancelled)
        [NSApp presentError:error];
}

- (void)webView:(WKWebView *)view
    runOpenPanelWithParameters:(WKOpenPanelParameters *)params
              initiatedByFrame:(WKFrameInfo *)frame
             completionHandler:(void (^)(NSArray<NSURL *> *))finish {
    if (![self local:frame.request.URL]) {
        finish(nil);
        return;
    }
    NSOpenPanel *panel = NSOpenPanel.openPanel;
    panel.allowsMultipleSelection = params.allowsMultipleSelection;
    panel.canChooseDirectories = NO;
    [panel beginSheetModalForWindow:self.window
                  completionHandler:^(NSModalResponse r) {
                      finish(r == NSModalResponseOK ? panel.URLs : nil);
                  }];
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        NSApplication *app = NSApplication.sharedApplication;
        __attribute__((objc_precise_lifetime)) PostHub *host = [PostHub new];
        app.delegate = host;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        [app run];
    }
    return 0;
}
