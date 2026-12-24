import { RefObject, useEffect, useRef } from 'react';

/** Calls `onResize` when the element changes size (the panel below opening, the phone turning). */
export function useResize(element: RefObject<HTMLElement>, onResize: () => void) {
    const callback = useRef(onResize);
    callback.current = onResize;

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;
        const schedule = () => {
            clearTimeout(timer);
            timer = setTimeout(() => callback.current(), 150);
        };

        const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
        if (element.current) observer?.observe(element.current);

        return () => {
            clearTimeout(timer);
            observer?.disconnect();
        };
    }, [element]);
}
