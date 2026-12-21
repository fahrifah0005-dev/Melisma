/** One family: 16 unit grid, 1.5 stroke, square caps, mitered joins. */
const base = { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "square" as const, strokeLinejoin: "miter" as const, "aria-hidden": true };

export const IconPlay = () => (<svg {...base}><path d="M4 2.5V13.5L13 8Z" fill="currentColor" stroke="none" /></svg>);
export const IconPause = () => (<svg {...base}><path d="M4.5 2.5V13.5M11.5 2.5V13.5" strokeWidth="2.5" strokeLinecap="butt" /></svg>);
export const IconUndo = () => (<svg {...base}><path d="M5 3L2 6L5 9M2 6H10A4 4 0 0 1 10 14H6" /></svg>);
export const IconRedo = () => (<svg {...base}><path d="M11 3L14 6L11 9M14 6H6A4 4 0 0 0 6 14H10" /></svg>);
export const IconDownload = () => (<svg {...base}><path d="M8 2V10M4.5 6.5L8 10L11.5 6.5M2.5 13.5H13.5" /></svg>);
export const IconUpload = () => (<svg {...base}><path d="M8 10V2M4.5 5.5L8 2L11.5 5.5M2.5 13.5H13.5" /></svg>);
export const IconClose = () => (<svg {...base}><path d="M3 3L13 13M13 3L3 13" /></svg>);
export const IconSearch = () => (<svg {...base}><path d="M10.5 10.5L14 14M7 11.5A4.5 4.5 0 1 1 7 2.5A4.5 4.5 0 0 1 7 11.5Z" /></svg>);
