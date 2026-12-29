// Used only for displaying notifications from the open tracker tab.
self.addEventListener("notificationclick",event=>{
    event.notification.close();
    event.waitUntil((async()=>{
        const url=new URL("../../rob-run-server-tracker",self.location.href);
        const tabs=await self.clients.matchAll({type:"window",includeUncontrolled:true});
        const tracker=tabs.find(client=>new URL(client.url).pathname===url.pathname);
        if(tracker) await tracker.focus();
        else await self.clients.openWindow(url.href);
    })());
});
