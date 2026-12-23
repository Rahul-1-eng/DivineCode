const paths = {
  check: 'M4 12l5 5L20 6',
  code: 'M7 6l-5 6 5 6M17 6l5 6-5 6M14 3l-4 18',
  network: 'M9 3h6v6H9zM3 15h6v6H3zM15 15h6v6h-6zM12 9v3M6 15v-3h12v3',
  back: 'M20 12H4m7-7-7 7 7 7',
  home: 'M3 11l9-8 9 8m-16-1v11h5v-7h4v7h5V10',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2 5.5 5 5',
  star: 'm12 2 3.1 6.5 7 .9-5.1 5 .9 7-5.9-3.3L5.8 21.4l1.2-7-5.1-5 7-.9Z',
  chat: 'M8 19H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-5l-5 3Zm0-9 2 2-2 2m5 0h3',
  image: 'M3 5h18v14H3zM3 16l5-5 3 3 3-3 7 7M16 8h.1',
  send: 'm5 11 7-7 7 7m-7-7v16',
  close: 'M6 6l12 12M6 18 18 6',
  bell: 'M9 19a3 3 0 0 0 6 0M12 2v2m0 0a6 6 0 0 0-6 6q0 4-3 7h18q-3-3-3-7a6 6 0 0 0-6-6Z',
  trophy: 'M7 4h10v5a5 5 0 0 1-10 0ZM7 6H3q0 6 5 6M17 6h4q0 6-5 6M12 14v6M8 20h8',
  wallet: 'M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12a2 2 0 0 0 2 2h15V8m0 4h-5v4h5',
  mic: 'M9 6a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v3M9 21h6',
  add: 'M4 5h16v15H4ZM8 3v4M16 3v4M4 10h16M12 13v4M10 15h4',
  play: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-11-4 6 4-6 4Z',
  eye: 'M2 12Q12-3 22 12 12 27 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  hidden: 'M3 3l18 18M8 6q7-4 14 6l-3 4M5 8l-3 4q6 9 14 6',
} as const;

export default function Icon({name,size=18,filled=false}:{
  name:keyof typeof paths; size?:number; filled?:boolean;
}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
    fill={filled?'currentColor':'none'} stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" style={{flexShrink:0,verticalAlign:'middle'}}>
    <path d={paths[name]}/>
  </svg>;
}
