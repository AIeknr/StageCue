// Node-API / AppKit bridge, called only from the Electron main thread.
// No foreign windows, keyboard events, desktop moves or process activation.
#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>
#define NAPI_VERSION 8
#include "headers/node_api.h"
#include <string.h>

static napi_value fail(napi_env env,const char *msg){
    napi_throw_error(env, "STAGE_PANEL", msg);
    return NULL;
}
static NSUInteger changes=0;
static id spaceObserver;
static napi_value stagePanel(napi_env env,napi_callback_info info){
    if(![NSThread isMainThread]) return fail(env,"AppKit requires the main thread");
    @autoreleasepool {
      @try {
        size_t argc=2,n=0; napi_value argv[2],result; void *bytes=NULL;
        if(napi_get_cb_info(env,info,&argc,argv,NULL,NULL)!=napi_ok || argc<1 ||
           napi_get_buffer_info(env,argv[0],&bytes,&n)!=napi_ok || n!=sizeof(void*))
             return fail(env,"Invalid output view");
        void *ptr=NULL; memcpy(&ptr,bytes,n);
        NSView *view=(__bridge NSView *)ptr;
        NSWindow *w=view.window;
        if(!w || w==NSApp.mainWindow || w.keyWindow)
            return fail(env,"Output must be a separate non-key window");
        if(argc==2){
            uint32_t display=0;
            if(napi_get_value_uint32(env,argv[1],&display)!=napi_ok) return fail(env,"Missing display ID");
            NSScreen *destination=nil;
            for(NSScreen *s in NSScreen.screens){
                if([s.deviceDescription[@"NSScreenNumber"] unsignedIntValue]==display){ destination=s;break; }
            }
            if(!destination) return fail(env,"The selected screen has disconnected");
            if(!spaceObserver){
              spaceObserver=[NSWorkspace.sharedWorkspace.notificationCenter
               addObserverForName:NSWorkspaceActiveSpaceDidChangeNotification object:nil queue:NSOperationQueue.mainQueue
               usingBlock:^(NSNotification *note){ changes++; }];
            }
            w.animationBehavior=NSWindowAnimationBehaviorNone;
            w.hidesOnDeactivate=NO;
            w.canHide=NO;
            w.ignoresMouseEvents=YES;
            w.hasShadow=NO;
            w.excludedFromWindowsMenu=YES;
            w.restorable=NO;
            if([w isKindOfClass:[NSPanel class]]){
                [(NSPanel *)w setBecomesKeyOnlyIfNeeded:YES];
            }
            NSWindowCollectionBehavior mask=NSWindowCollectionBehaviorCanJoinAllSpaces |
                NSWindowCollectionBehaviorFullScreenAuxiliary | NSWindowCollectionBehaviorStationary |
                NSWindowCollectionBehaviorIgnoresCycle | NSWindowCollectionBehaviorFullScreenDisallowsTiling;
            // NSWindowCollectionBehaviorCanJoinAllApplications since macOS 13, with older SDKs.
            if(@available(macOS 13.0,*)){ mask|=(1UL<<18); }
            w.collectionBehavior=mask;
            // The canvas is opaque. Keep this overlay non-opaque to WindowServer
            // so it does not advertise a new opaque desktop above other players.
            w.opaque=NO; w.backgroundColor=NSColor.clearColor;
            w.level=NSScreenSaverWindowLevel+1;
            [w setFrame:destination.frame display:NO animate:NO];
            if(!NSEqualRects(w.frame,destination.frame)) return fail(env,"Screen bounds changed");
        }
        uint32_t flags=((uint32_t)changes<<2)|(w.visible?1:0)|(w.onActiveSpace?2:0);
        napi_create_uint32(env,flags,&result);
        return result;
      } @catch(NSException *e) { return fail(env,e.reason.UTF8String); }
    }
}
NAPI_MODULE_INIT(){
    napi_value fn;
    if(napi_create_function(env,"configure",NAPI_AUTO_LENGTH,stagePanel,NULL,&fn)!=napi_ok) return NULL;
    return fn;
}
