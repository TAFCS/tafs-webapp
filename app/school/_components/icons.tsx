import type { ReactNode } from 'react';

function Svg({ size = 16, width = 1.6, children }: { size?: number; width?: number; children: ReactNode }) {
    return (
        <svg
            aria-hidden="true"
            width={size}
            height={size}
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ flex: '0 0 auto' }}
        >
            {children}
        </svg>
    );
}

export const ArrowLeft = () => <Svg><path d="M13 8H3M7 4L3 8l4 4" /></Svg>;
export const ArrowRight = ({ size = 16 }: { size?: number }) => <Svg size={size}><path d="M3 8h10M9 4l4 4-4 4" /></Svg>;
export const ArrowUpRight = ({ size = 16 }: { size?: number }) => <Svg size={size}><path d="M5 11L11 5M6 5h5v5" /></Svg>;
export const Book = () => (
    <Svg width={1.4}>
        <path d="M2 3.5h4a2 2 0 0 1 2 2V13a1.5 1.5 0 0 0-1.5-1.5H2zM14 3.5h-4a2 2 0 0 0-2 2V13a1.5 1.5 0 0 1 1.5-1.5H14z" />
    </Svg>
);
export const Calendar = () => (
    <Svg width={1.4}>
        <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
        <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
    </Svg>
);
export const Pin = () => (
    <Svg size={18} width={1.4}>
        <path d="M8 14s4.5-4.2 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 9.8 8 14 8 14z" />
        <circle cx="8" cy="6.5" r="1.6" />
    </Svg>
);
export const MenuIcon = () => <Svg size={18} width={1.5}><path d="M3 5.5h10M3 10.5h10" /></Svg>;
export const CloseIcon = () => <Svg size={18} width={1.5}><path d="M4 4l8 8M12 4l-8 8" /></Svg>;
