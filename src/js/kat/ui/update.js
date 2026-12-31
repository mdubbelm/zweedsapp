/**
 * Melding als er een nieuwe versie klaarstaat.
 *
 * De service worker haalt een nieuwe versie zelf op en neemt het dan over
 * (controllerchange). De pagina die open staat blijft de oude tot je ververst.
 * We herladen nooit vanzelf: de balk staat boven de pagina, en tijdens een
 * rondje is hij er niet omdat dan het vraagscherm open staat.
 */

import { icon } from './icons.js';

const CHECK_EVERY = 60 * 60 * 1000;

export function watchUpdates(onReady) {
    const sw = navigator.serviceWorker;
    if (!sw) {
        return;
    }
    // Zonder controller is dit het eerste bezoek; dan is er niets te verversen.
    let known = Boolean(sw.controller);
    sw.addEventListener('controllerchange', () => {
        if (known) {
            onReady();
        }
        known = true;
    });
    let last = Date.now();
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - last < CHECK_EVERY) {
            return;
        }
        last = Date.now();
        sw.getRegistration()
            .then(reg => reg && reg.update())
            .catch(() => {
                // Geen internet: volgende keer weer.
            });
    });
}

export function updateBar() {
    return `<div class="update-bar" role="status"><span>Er staat een nieuwe versie klaar.</span><button class="btn small" data-act="update">${icon('refresh', 16)} Verversen</button></div>`;
}
