/**
 * Start als alle werelden gehaald zijn: elke dag is Cleo ergens anders.
 *
 * Bovenaan de plek van vandaag met één grote knop, daaronder twee andere
 * dingen die per dag wisselen, en onderaan de werelden om terug te kijken.
 * Komt er later een wereld bij, dan gaat het pad gewoon weer verder.
 */

import { escapeHtml as esc } from '../utils/helpers.js';
import { ITEMS, RIJTJES } from '../content/items.js';
import { PACK_ITEMS, packById } from '../content/packs.js';
import { OUTINGS } from '../content/uitjes.js';
import { RULES, FALSE_FRIENDS } from '../content/ontdekken.js';
import { addDays, daysBetween } from '../engine/dates.js';
import {
    buildDaily,
    chestState,
    pickPlace,
    rotate,
    wasAway,
    ROUND_SIZE,
    ROUNDS_PER_CHEST,
    SHORT_SIZE
} from '../engine/daily.js';
import { sprintPool } from '../engine/challenge.js';
import { mineItems } from '../engine/lezen.js';
import { scene } from '../art/scenes.js';
import { cleo } from '../art/cleo.js';
import { icon } from './ui/icons.js';
import { chest } from './ui/props.js';
import { vandaagHtml, cleoOutfit } from './ui/vandaag.js';
import { calendarFor, inDaysText, nlName, svName, WEETJE } from './feest.js';
import { BLURB } from './uitjes.js';
import { WORLDS } from './worlds.js';

/** Op dit apparaat: waar Cleo vandaag is en waar ze de vorige keer was. */
const PLACE_KEY = 'svenska-kat-plek';

function readPlace() {
    try {
        return JSON.parse(localStorage.getItem(PLACE_KEY)) || {};
    } catch {
        return {};
    }
}

/** De feestdagen rond een dag. Een markt van dagen telt alleen op de eerste dag als feestdag. */
function feastsAround(day) {
    const cal = calendarFor(day);
    const first = cal.today.filter(e => daysBetween(e.date, day) === 0);
    return {
        cal,
        feasts: first.map(e => e.holiday).sort((a, b) => (a.span || 1) - (b.span || 1)),
        upcoming: [...cal.today.filter(e => !first.includes(e)), ...cal.upcoming]
    };
}

/** Kies een plek voor een dag, niet dezelfde als de vorige. */
function choose(app, day, previous) {
    const { feasts, upcoming } = feastsAround(day);
    return pickPlace({ day, srs: app.state.srs, outings: OUTINGS, feasts, upcoming, previous });
}

/** Onthoud de plek van vandaag, die van morgen en waar je ook heen kunt. */
function savePlace(app, day, id, offer) {
    const next = addDays(day, 1);
    const plan = { day, id, offer, next: { day: next, id: choose(app, next, id).id } };
    try {
        localStorage.setItem(PLACE_KEY, JSON.stringify(plan));
    } catch {
        // Opslag vol of geblokkeerd: dan kiest de app opnieuw.
    }
}

/** De plek van vandaag. Blijft de hele dag gelijk, ook na een rondje. */
export function placeOfDay(app) {
    const day = app.calendarDay();
    const saved = readPlace();
    if (saved.day === day && packById(saved.id)) {
        return packById(saved.id);
    }
    // Wat gisteren als "morgen" op het scherm stond, klopt vandaag ook.
    const promised = saved.next && saved.next.day === day && packById(saved.next.id);
    const place = promised || choose(app, day, saved.id || null);
    const open = OUTINGS.filter(o => o.id !== place.id && o.items.some(i => !app.state.srs[i.id]));
    const rest = OUTINGS.filter(o => o.id !== place.id && !open.includes(o));
    const offer = [...rotate(open, day, 2), ...rotate(rest, day, 2)].slice(0, 2);
    savePlace(app, day, place.id, [place.id, ...offer.map(o => o.id)]);
    return place;
}

/** Zelf een andere plek kiezen voor vandaag. */
export function swapPlace(app, id) {
    const saved = readPlace();
    if ((saved.offer || []).includes(id) && packById(id)) {
        savePlace(app, app.calendarDay(), id, saved.offer);
    }
}

/** De naam van de plek waar Cleo morgen is. */
export function placeTomorrow() {
    const { next } = readPlace();
    const place = next && packById(next.id);
    return place ? nlName(place) : '';
}

/** Het rondje van vandaag, met de vorm die bij Start gekozen is. */
export function dailyRound(app, style) {
    const s = app.state;
    return buildDaily({
        place: placeOfDay(app),
        items: [...ITEMS, ...PACK_ITEMS, ...mineItems(s)],
        srs: s.srs,
        today: app.today(),
        style: style || s.settings.style || 'mix',
        size: wasAway(s.streak, app.today()) ? SHORT_SIZE : ROUND_SIZE
    });
}

/** Hoeveel rondjes er vandaag al gespeeld zijn. */
export function roundsToday(app) {
    const d = app.state.daily;
    return d && d.day === app.today() ? d.rounds : 0;
}

const words = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function placeText(app, place) {
    if (OUTINGS.includes(place)) {
        return {
            kick: 'Vandaag',
            title: place.title,
            sv: place.sv,
            blurb: BLURB[place.id] || ''
        };
    }
    const { cal } = feastsAround(app.calendarDay());
    const soon = cal.upcoming.find(e => e.holiday.id === place.id);
    const kick = soon ? place.approx || inDaysText(soon.inDays) : 'Vandaag in Zweden';
    return {
        kick: kick.replace(/^./, c => c.toUpperCase()),
        title: nlName(place),
        sv: svName(place),
        blurb: WEETJE[place.id] || ''
    };
}

/** Twee dingen naast het rondje, elke dag andere. Lezen staat er altijd bij als die knop aan staat. */
function extras(app, showLezen) {
    const s = app.state;
    const day = app.calendarDay();
    const found = s.ontdek || { cracked: {}, friends: {} };
    const rule = RULES.find(
        r =>
            r.crack.some(([sv]) => !found.cracked[`ck-${r.id}-${sv}`]) ||
            !found.cracked[`ck-${r.id}-bouw`]
    );
    const rijtje = rotate(RIJTJES, day)[0];
    const sprint = sprintPool([...ITEMS, ...mineItems(s)], s.srs).length;
    const lezen = {
        ic: 'book',
        title: 'Lezen',
        sub: 'Nieuws in makkelijk Zweeds',
        attrs: 'data-act="open-sub" data-sub="lezen"'
    };
    const all = [
        rule && {
            ic: 'key',
            title: `Codekraker: ${esc(rule.title)}`,
            sub: `${esc(rule.examples[0][0])} is ${esc(rule.examples[0][1])}. En de rest?`,
            attrs: `data-act="open-rule" data-id="${esc(rule.id)}"`
        },
        {
            ic: 'beuken',
            title: `Rabbla: ${esc(rijtje.title)}`,
            sub: `${rijtje.rows.length} regels, hardop`,
            attrs: `data-act="open-rijtje" data-id="${esc(rijtje.id)}"`
        },
        {
            ic: 'mask',
            title: 'Valse vrienden',
            sub: `${Object.keys(found.friends).length} van ${FALSE_FRIENDS.length} doorzien`,
            attrs: 'data-act="friends"'
        },
        sprint >= 4 && {
            ic: 'stopwatch',
            title: 'Sprint',
            sub: `60 seconden. Je record is ${s.sprintBest || 0}`,
            attrs: 'data-act="sprint"'
        }
    ].filter(Boolean);
    return [...(showLezen ? [lezen] : []), ...rotate(all, day, showLezen ? 1 : 2)]
        .map(
            x => `<button class="row" ${x.attrs}>
                <span class="ic">${icon(x.ic)}</span>
                <span><h3>${x.title}</h3><p>${x.sub}</p></span>
                <span class="end">${icon('chevron', 20)}</span>
            </button>`
        )
        .join('');
}

/** Knoppen om een gehaalde wereld terug te zien; op een wereld zelf ook de weg terug. */
export function worldChips(viewing = null) {
    const back = viewing ? `<button data-act="to-today">Vandaag</button>` : '';
    return `<div class="world-switch" role="group" aria-label="Werelden">${back}${WORLDS.map(
        w =>
            `<button data-world="${w.id}" aria-pressed="${w.id === viewing}">${esc(w.title)}</button>`
    ).join('')}</div>`;
}

/** Hoe ver de volgende kist is. Staat hij klaar, dan is de grote knop de kist. */
function chestLine(box) {
    if (box.ready) {
        return '';
    }
    return `<div class="dag-kist">${chest(false, 40)}<div><span>Nog ${words(box.left, 'rondje', 'rondjes')} tot de kist</span><div class="bar"><i style="width:${(box.into / ROUNDS_PER_CHEST) * 100}%"></i></div></div></div>`;
}

/**
 * Het startscherm van vandaag.
 * @param {{chips: string, styles: string, show: object}} parts
 *        stukjes die Start ook op het pad gebruikt; show: wat er aan staat bij Instellingen
 */
export function renderDaily(app, { chips, styles, show }) {
    const place = placeOfDay(app);
    const t = placeText(app, place);
    const round = dailyRound(app);
    const played = roundsToday(app);
    const fresh = round.newIds.length;
    const inside = [
        fresh ? words(fresh, 'nieuw', 'nieuwe') : '',
        round.reviewCount ? `${round.reviewCount} om op te halen` : ''
    ]
        .filter(Boolean)
        .join(', ');
    const isFeast = calendarFor(app.calendarDay()).today.some(e => e.holiday.id === place.id);
    const away = !played && wasAway(app.state.streak, app.today());
    const box = chestState(app.state.daily);
    const others = readPlace().offer.filter(id => id !== place.id);

    return `<main class="page dag-page">
        ${chips}
        <article class="dag" aria-labelledby="dag-titel">
            <div class="dag-art">${scene(place.id)}<span class="dag-cleo">${cleo(played ? 'happy' : 'sit', 104, cleoOutfit(app))}</span></div>
            <div class="dag-body">
                <p class="dag-kick">${esc(t.kick)}</p>
                <h1 id="dag-titel">${esc(t.title)}</h1>
                <p class="ut-sv" lang="sv">${esc(t.sv)}</p>
                <p class="ut-blurb">${esc(t.blurb)}</p>
                ${away ? '<p class="dag-klaar">Fijn dat je er bent. Een kort rondje om weer in te komen.</p>' : ''}
                ${
                    played
                        ? `<p class="dag-klaar" role="status">${icon('check', 20)}<span>${words(played, 'rondje', 'rondjes')} gespeeld. Morgen: <b>${esc(placeTomorrow())}</b>.</span></p>`
                        : ''
                }
                ${
                    box.ready
                        ? `<button class="btn wide" data-act="go">${icon('gift', 20)} Maak de kist open</button>`
                        : `<button class="btn wide${played ? ' soft' : ''}" data-act="go">${icon('play', 18)} ${played ? 'Nog een rondje' : 'Ga mee'}</button>
                <p class="dag-in">${inside}</p>
                ${styles}`
                }
                ${chestLine(box)}
            </div>
        </article>
        <div class="dag-anders">
            <p>Liever ergens anders heen?</p>
            <div class="world-switch">${others
                .map(
                    id =>
                        `<button data-act="swap" data-id="${esc(id)}">${esc(nlName(packById(id)))}</button>`
                )
                .join(
                    ''
                )}${show.uitjes ? '<button data-act="open-sub" data-sub="uitjes">Alle uitjes</button>' : ''}</div>
        </div>
        ${show.vandaag && !isFeast ? vandaagHtml(app) : ''}
        <h2 class="dag-h">Ook leuk vandaag</h2>
        <div class="list">${extras(app, show.lezen)}</div>
        <h2 class="dag-h">Terugkijken</h2>
        ${worldChips()}
    </main>`;
}
