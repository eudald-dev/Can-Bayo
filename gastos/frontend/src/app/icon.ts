import { Component, input } from '@angular/core';

export type IconName =
  | 'chart' | 'inbox' | 'list' | 'bank' | 'settings' | 'refresh' | 'upload' | 'search'
  | 'chevron' | 'check' | 'x' | 'logout' | 'plus' | 'trash' | 'alert' | 'calendar'
  | 'wallet' | 'file' | 'tag' | 'link' | 'back' | 'bell' | 'target' | 'download'
  | 'home' | 'washer' | 'dish' | 'tv' | 'music' | 'power' | 'play' | 'pause' | 'stop' | 'minus'
  | 'volume' | 'mute' | 'next' | 'prev';

/** Iconos de trazo (24x24) dibujados inline, sin dependencias. */
@Component({
  selector: 'app-icon',
  standalone: true,
  host: { style: 'display:inline-flex;line-height:0' },
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" [attr.stroke-width]="stroke()" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      @switch (name()) {
        @case ('chart') { <path d="M21 12a9 9 0 1 1-9-9v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/> }
        @case ('inbox') { <path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/> }
        @case ('list') { <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/> }
        @case ('bank') { <path d="M3 21h18M5 17v-6M9.5 17v-6M14.5 17v-6M19 17v-6M12 3l9 5H3z"/> }
        @case ('settings') { <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/> }
        @case ('refresh') { <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/> }
        @case ('upload') { <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/> }
        @case ('search') { <circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/> }
        @case ('chevron') { <path d="m9 18 6-6-6-6"/> }
        @case ('back') { <path d="m15 18-6-6 6-6"/> }
        @case ('check') { <path d="M20 6 9 17l-5-5"/> }
        @case ('x') { <path d="M18 6 6 18M6 6l12 12"/> }
        @case ('logout') { <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/> }
        @case ('plus') { <path d="M12 5v14M5 12h14"/> }
        @case ('trash') { <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/> }
        @case ('alert') { <path d="M12 9v4M12 17h.01"/><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/> }
        @case ('calendar') { <rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/> }
        @case ('wallet') { <path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/> }
        @case ('file') { <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/> }
        @case ('tag') { <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><path d="M7 7h.01"/> }
        @case ('bell') { <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/> }
        @case ('home') { <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/> }
        @case ('washer') { <rect x="4" y="2" width="16" height="20" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M8 6h.01M11 6h.01"/> }
        @case ('dish') { <rect x="4" y="2" width="16" height="20" rx="2"/><path d="M4 7h16M8 12h8M8 16h8"/> }
        @case ('tv') { <rect x="2" y="5" width="20" height="13" rx="2"/><path d="M8 21h8M12 18v3"/> }
        @case ('music') { <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/> }
        @case ('power') { <path d="M12 2v10"/><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/> }
        @case ('play') { <path d="M7 4l13 8-13 8z"/> }
        @case ('pause') { <path d="M8 4v16M16 4v16"/> }
        @case ('stop') { <rect x="5" y="5" width="14" height="14" rx="1"/> }
        @case ('minus') { <path d="M5 12h14"/> }
        @case ('volume') { <path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/> }
        @case ('mute') { <path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/> }
        @case ('next') { <path d="m5 4 10 8-10 8z"/><path d="M19 5v14"/> }
        @case ('prev') { <path d="m19 20-10-8 10-8z"/><path d="M5 19V5"/> }
        @case ('download') { <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/> }
        @case ('target') { <circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12h.01"/> }
        @case ('link') { <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/> }
      }
    </svg>
  `,
})
export class IconComponent {
  name = input.required<IconName>();
  size = input(22);
  stroke = input(1.8);
}
