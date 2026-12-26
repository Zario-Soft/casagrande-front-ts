/**
 * The 3D and tracking libraries are plain browser scripts in `public/try-on-vendor`,
 * loaded only when the try-on page needs them.
 */
export const VENDOR_URL = `${process.env.PUBLIC_URL ?? ''}/try-on-vendor`;

declare global {
    interface Window {
        THREE?: any,
        HandTrackerThreeHelper?: any,
    }
}

const loading = new Map<string, Promise<void>>();

function loadScript(file: string): Promise<void> {
    let promise = loading.get(file);

    if (!promise) {
        promise = new Promise<void>((resolve, reject) => {
            const script = document.createElement('script');
            script.src = `${VENDOR_URL}/${file}`;
            script.onload = () => resolve();
            script.onerror = () => {
                loading.delete(file);
                script.remove();
                reject(new Error(`Could not load ${file}`));
            };
            document.body.appendChild(script);
        });
        loading.set(file, promise);
    }

    return promise;
}

export async function loadThree(): Promise<any> {
    await loadScript('three.min.js');
    return window.THREE;
}

export async function loadTracker(): Promise<{ THREE: any, tracker: any }> {
    const THREE = await loadThree();

    // order matters: each file uses the ones before it
    for (const file of ['WebARRocksHand.js', 'OneEuroLMStabilizer.js', 'HandTrackerThreeHelper.js', 'bridge.js']) {
        await loadScript(file);
    }

    return { THREE, tracker: window.HandTrackerThreeHelper };
}
