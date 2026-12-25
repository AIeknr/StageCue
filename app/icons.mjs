const paths={
 trash:"M3 6h18M9 6V3h6v3M5 6l1 14q0 1 1 1h10q1 0 1-1l1-14M10 10v7M14 10v7",
 eye:"M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
 eyeOff:"M3 3l18 18M9 5.6A12 12 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3 4M6 7a18 18 0 0 0-4 5s4 7 10 7c1.7 0 3.3-.6 4.6-1.3M10 10a3 3 0 0 0 4 4",
 more:"M5 12h.2M12 12h.2M19 12h.2",
 camera:"M2 7h5l2-3h6l2 3h5v13H2z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
 gear:"M10 2h4l1 3 3 1 2-.5 2 4-2 2v2l2 2-2 4-3-1-2 1-1 3h-4l-1-3-2-1-3 1-2-4 2-2v-2l-2-2 2-4 3 .5 2-1z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
 layout:"M3 4h18v16H3zM9 4v12M3 15h18M15 4v11",
 add:"M12 5v14M5 12h14",minus:"M5 12h14",folder:"M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 11h18",
 save:"M5 3h12l4 4v12q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM7 21v-8h10v8M8 3v5h7V3",
 monitor:"M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM8 21h8M12 18v3",
 black:"M5 5h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM4 20 20 4",
 help:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3M12 17v.1",
 list:"M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1",
 video:"M4 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM16 10l6-4v12l-6-4Z",
 sound:"M2 10v4M6 6v12M10 3v18M14 8v8M18 5v14M22 10v4",
 edit:"M4 16 16 4q1.4-1.4 3 0l1 1q1.4 1.4 0 3L8 20l-5 1ZM14 6l4 4",
 up:"M5 11l7-7 7 7M12 4v16",down:"M5 13l7 7 7-7M12 20V4",sort:"M6 3v18M2 17l4 4 4-4M12 5h9M12 10h7M12 15h5",
 undo:"M4 11h10c8 0 8 9 0 9h-2M9 6l-5 5 5 5",grip:"M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1",
 tracks:"M3 4h12v6H3zM19 4h2v6h-2zM3 14h4v6H3zM11 14h10v6H11z",fit:"M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3",
 music:"M9 18V6l12-3v12M9 10l12-3M9 18a3.5 2.6 0 1 1-7 0 3.5 2.6 0 0 1 7 0M21 15a3.5 2.6 0 1 1-7 0 3.5 2.6 0 0 1 7 0",
 play:"M6 4v16l13-8Z",stop:"M5 5h14v14H5Z",pause:"M6 4h3v16H6zM15 4h3v16h-3z",
 prev:"M5 5v14M19 5v14L8 12Z",next:"M19 5v14M5 5v14l11-7Z",
 volume:"M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8M19 5q7 7 0 14",mute:"M3 9h4l5-4v14l-5-4H3ZM16 9l6 6M22 9l-6 6",
 loop:"M5 14a6 6 0 0 1 5-9h8l-3-3M19 10a6 6 0 0 1-5 9H6l3 3M15 8l3-3M9 16l-3 3",
 close:"M6 6l12 12M6 18 18 6",split:"M12 2v20M8 7H3v10h5M16 7h5v10h-5",arrow:"M5 12h14m-6-6 6 6-6 6"
};
Object.assign(paths,{"lock":"M6 10h12q2 0 2 2v8H4v-8q0-2 2-2M8 10V7a4 4 0 0 1 8 0v3M12 14v2","check":"M5 12l4 4L19 6","tune":"M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0","broadcast":"M9 12a3 3 0 1 1 6 0 3 3 0 1 1-6 0M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10M4 4a11 11 0 0 0 0 16M20 4a11 11 0 0 1 0 16","reset":"M3 4v6h6M3 10a9 9 0 1 1 2 8","flag":"M5 21V3m0 1c6-5 7 5 15 0v10c-7 5-10-5-15 0","hold":"M4 3v18M20 3v18M9 7v10M15 7v10","link":"M10 14a5 5 0 0 0 7 0l3-3a5 5 0 1 0-7-7l-2 2M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2","pad":"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z","clock":"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2","quote":"M5 4h14q2 0 2 2v10q0 2-2 2H10l-6 4v-4q-1 0-1-2V6q0-2 2-2M7 9h10M7 13h7","bell":"M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 2 4 0","wind":"M3 8h10a2.5 2.5 0 1 0-2.5-2.5M2 12h17a2.5 2.5 0 1 0-2.5-2.5M4 16h8a2.5 2.5 0 1 1-2.5 2.5","knock":"M3 21h18m-15 0V4l11-2v19M13 12h.1M19 6h2v15","walk":"M7 15H3L2 9q0-6 3-6t3 6zM4 18h3v2q-2 2-3 0zM15 11h4l1-5q0-4-3-4t-3 4zM16 14h3v1q-1.5 2-3 0Z"});
const svg=k=>`<svg viewBox="0 0 24 24" fill="${['play','pause','stop','next','prev'].includes(k)?'currentColor':'none'}" stroke="currentColor" stroke-width="${k==='grip'?3:1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const icon=k=>`<i>${svg(k)}</i>`;
document.querySelectorAll('[data-i]').forEach(e=>e.innerHTML=svg(e.dataset.i));


export {icon,svg};
