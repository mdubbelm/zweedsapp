/**
 * Na de laatste wereld: elke dag een rondje op een andere plek.
 *
 * Het pad is dan uitgespeeld, maar de stof niet. Elke dag kiest de app een
 * uitje of feestdag en maakt een rondje van ongeveer tien vragen: een paar
 * nieuwe woorden van die plek, aangevuld met wat aan herhaling toe is.
 * Puur en zonder DOM, zodat het te testen is.
 */

import { daysBetween } from './dates.js';
import { applyStyle, recallMode } from './challenge.js';
import { dueItems } from './srs.js';

export const ROUND_SIZE = 10;
/** Na een paar dagen weg begint het met een kort rondje. */
export const SHORT_SIZE = 6;
export const AWAY_DAYS = 4;
/** Na elke drie rondjes staat er een kist klaar. */
export const ROUNDS_PER_CHEST = 3;
/** Zo lang van tevoren doet een feestdag al mee ("over 6 dagen"). */
export const SOON_DAYS = 14;
/** Bij zoveel openstaande herhalingen komt er minder nieuw bij. */
export const BACKLOG = 20;
const MIN_CHOICE = 3;

/** Doorlopend dagnummer, om per dag iets anders te kiezen. */
export function dayNumber(day) {
    return daysBetween('2026-01-01', day);
}

/** Kies per dag één (of meer opeenvolgende) uit een lijst, elke dag een plek verder. */
export function rotate(list, day, count = 1) {
    const n = list.length;
    const start = ((dayNumber(day) % n) + n) % n;
    return Array.from({ length: Math.min(count, n) }, (_, i) => list[(start + i) % n]);
}

const hasNew = (pack, srs) => pack.items.some(it => !srs[it.id]);

/**
 * De plek van vandaag.
 *
 * Een feestdag gaat altijd voor. Anders de uitjes waar nog iets nieuws ligt
 * en de feestdagen die eraan komen; raakt dat op, dan ook feestdagen verder
 * weg en als laatste alle uitjes opnieuw. Nooit twee dagen dezelfde plek.
 *
 * @param {object} o
 * @param {string} o.day 'YYYY-MM-DD'
 * @param {object} o.srs herhaalrecords
 * @param {Array} o.outings alle uitjes
 * @param {Array} o.feasts feestdagen van vandaag
 * @param {Array<{holiday: object, inDays: number}>} o.upcoming op volgorde van datum
 * @param {string|null} o.previous de plek van de vorige keer
 */
export function pickPlace({ day, srs, outings, feasts = [], upcoming = [], previous = null }) {
    if (feasts.length) {
        return feasts[0];
    }
    const other = p => p.id !== previous;
    // Wat morgen gevierd wordt, bewaren we voor morgen.
    const ahead = upcoming.filter(e => e.inDays !== 1 && hasNew(e.holiday, srs));
    const pool = [
        ...outings.filter(p => hasNew(p, srs)),
        ...ahead.filter(e => e.inDays <= SOON_DAYS).map(e => e.holiday)
    ].filter(other);
    const spare = [
        ...ahead.filter(e => e.inDays > SOON_DAYS).map(e => e.holiday),
        ...outings
    ].filter(p => other(p) && !pool.includes(p));
    pool.push(...spare.slice(0, Math.max(0, MIN_CHOICE - pool.length)));
    return rotate(pool, day)[0];
}

function pickFresh(pack, srs, count) {
    const unseen = pack.items.filter(it => !srs[it.id]);
    const fields = new Set();
    const varied = unseen.filter(it => !fields.has(it.field) && fields.add(it.field));
    return [...varied, ...unseen.filter(it => !varied.includes(it))].slice(0, count);
}

/** Wat aan de beurt is; is dat te weinig, dan wat je het langst niet zag. */
function pickReviews(items, srs, today, count, exclude) {
    const byId = new Map(items.map(it => [it.id, it]));
    const usable = id => byId.has(id) && !exclude.has(id);
    const ids = dueItems(srs, today).filter(usable).slice(0, count);
    if (ids.length < count) {
        const rest = Object.entries(srs)
            .filter(([id]) => usable(id) && !ids.includes(id))
            .sort(([, a], [, b]) =>
                a.lastSeen < b.lastSeen ? -1 : a.lastSeen > b.lastSeen ? 1 : 0
            )
            .map(([id]) => id);
        ids.push(...rest.slice(0, count - ids.length));
    }
    return ids.map(id => byId.get(id));
}

/** Is de speler een paar dagen weggeweest? */
export function wasAway(streak, today) {
    return Boolean(streak && streak.last) && daysBetween(streak.last, today) >= AWAY_DAYS;
}

/** Stand van de kist: klaar om te openen, of hoeveel rondjes nog. */
export function chestState(daily) {
    const { total = 0, opened = 0 } = daily || {};
    const ready = Math.floor(total / ROUNDS_PER_CHEST) > opened;
    const into = total % ROUNDS_PER_CHEST;
    return {
        ready,
        into: ready ? ROUNDS_PER_CHEST : into,
        left: ready ? 0 : ROUNDS_PER_CHEST - into
    };
}

/**
 * Het rondje van vandaag.
 * @param {object} o
 * @param {object} o.place uitje of feestdag
 * @param {Array} o.items alle items die herhaald kunnen worden
 */
export function buildDaily({ place, items, srs, today, style = 'mix', size = ROUND_SIZE }) {
    const known = new Set(items.map(it => it.id));
    const backlog = dueItems(srs, today).filter(id => known.has(id)).length;
    const most = size < ROUND_SIZE ? 1 : 3;
    const fresh = pickFresh(place, srs, Math.min(most, backlog > BACKLOG ? 2 : 3));
    // Een nieuw woord telt voor twee vragen: eerst de kaart, later zonder.
    const reviews = pickReviews(
        items,
        srs,
        today,
        size - fresh.length * 2,
        new Set(fresh.map(it => it.id))
    );

    const q = (item, phase, extra = {}) => ({
        itemId: item.id,
        kind: item.kind,
        phase,
        mode: phase === 'card' ? 'card' : recallMode(item),
        ...extra
    });
    const rev = reviews.map(it => q(it, 'review'));
    const questions = [];
    // Kaart, twee herhalingen, dan hetzelfde woord zelf ophalen.
    for (const it of fresh) {
        questions.push(q(it, 'card', { guess: true }), ...rev.splice(0, 2), q(it, 'recall'));
    }
    questions.push(...rev);

    return {
        kind: 'daily',
        packId: place.id,
        style,
        newIds: fresh.map(it => it.id),
        reviewCount: reviews.length,
        questions: applyStyle(questions, style)
    };
}
