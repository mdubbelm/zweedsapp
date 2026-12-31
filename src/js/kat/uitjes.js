/**
 * Uitjes in Österlen: overzichtspagina en het beloningsscherm na een rondje.
 *
 * Elk uitje is een plek met een eigen tekening, de Zweedse naam, hoeveel
 * woorden je al gezien hebt en hoe lang het rondje is. De bakker staat
 * bovenaan, met een vitrine van Zweedse broodjes (bullar) om te beluisteren.
 */

import { escapeHtml as esc } from '../utils/helpers.js';
import { ITEMS } from '../content/items.js';
import { OUTINGS } from '../content/uitjes.js';
import { PACK_ITEMS, packById } from '../content/packs.js';
import { buildPackRound } from '../engine/packs.js';
import { sits } from '../engine/srs.js';
import { expectedAnswer } from '../engine/check.js';
import { scene, sceneSky, bun } from '../art/scenes.js';
import { cleo } from '../art/cleo.js';
import { icon } from './ui/icons.js';
import { calendarFor, inDaysText } from './feest.js';

/** Eigen korte zin per uitje (de scene-teksten in de content zijn voor later). */
export const BLURB = {
    simrishamn: 'Haven, rookvis en een ijsje. Met de bus of de trein erheen.',
    bageriet: 'Het ruikt naar kaneel en kardemom. Bestellen, afrekenen en bullar herkennen.',
    plockstalle: 'Zelf aardbeien plukken, wegen en betalen met Swish.',
    loppis: 'Snuffelen tussen lampen en truien, en een beetje afdingen.',
    kivik: 'Appelbomen, most en de markt bij het water.',
    'ales-stenar': 'Een schip van 59 stenen boven op de klif bij Kåseberga.',
    brosarp: 'Wandelen over de heuvels, tussen de schapen en sleutelbloemen.'
};

/**
 * De vitrine van de bakker. holiday: de dag van dit broodje.
 * Teksten kort houden: elk kaartje is één regel Zweeds, één regel Nederlands
 * en één regel over wanneer je het eet.
 */
const BULLAR = [
    { kind: 'kanelbulle', sv: 'kanelbulle', nl: 'met kaneel', holiday: 'kanelbullens-dag' },
    {
        kind: 'kardemummabulle',
        sv: 'kardemummabulle',
        nl: 'met kardemom',
        when: 'Elke dag bij de fika'
    },
    { kind: 'semla', sv: 'semla', nl: 'room en amandelspijs', holiday: 'fettisdagen' },
    { kind: 'lussekatt', sv: 'lussekatt', nl: 'met saffraan', holiday: 'lucia' },
    { kind: 'vetebrod', sv: 'vetebröd', nl: 'zoet tarwebrood', when: 'Ook als vetelängd' }
];

const SHORT_MONTHS = 'jan feb mrt apr mei jun jul aug sep okt nov dec'.split(' ');

/** "4 okt": past op één regel in een kaartje. */
function shortDate(day) {
    const [, m, d] = day.split('-').map(Number);
    return `${d} ${SHORT_MONTHS[m - 1]}`;
}

function knownDots(pack, srs) {
    const dots = pack.items
        .map(it => {
            const rec = srs[it.id];
            return `<i class="${rec ? (sits(rec) ? 'sits' : 'seen') : ''}"></i>`;
        })
        .join('');
    const seen = pack.items.filter(it => srs[it.id]).length;
    const label = seen
        ? `${seen} van ${pack.items.length} woorden al gezien`
        : `${pack.items.length} woorden, nog niets gezien`;
    return `<div class="ut-known"><span class="ut-dots" aria-hidden="true">${dots}</span><span>${label}</span></div>`;
}

function vitrine(day) {
    const cal = calendarFor(day);
    const all = [...cal.today, ...cal.upcoming];
    const when = b => {
        if (b.when) {
            return b.when;
        }
        const e = all.find(x => x.holiday.id === b.holiday);
        if (!e) {
            return '';
        }
        if (e.inDays === 0) {
            return 'Vandaag zijn eigen dag';
        }
        // Dichtbij: aftellen. Verder weg: gewoon de datum, zonder lange telling.
        return e.inDays <= 45
            ? `Eigen dag ${inDaysText(e.inDays)}`
            : `Eigen dag ${shortDate(e.date)}`;
    };
    const cards = BULLAR.map(
        b => `<button class="bulle" data-act="say" data-text="${esc(b.sv)}" aria-label="${esc(b.sv)}, ${esc(b.nl)}. Tik om te horen.">
            <span class="bulle-art">${bun(b.kind, 46)}<span class="bulle-ear">${icon('speaker', 12)}</span></span>
            <span class="bulle-sv" lang="sv">${esc(b.sv).replace('mumma', 'mumma&shy;')}</span>
            <span class="bulle-nl">${esc(b.nl)}</span>
            <span class="bulle-when">${esc(when(b))}</span>
        </button>`
    ).join('');
    return `<section class="vitrine" aria-label="In de vitrine">
        <p class="vit-head"><b>In de vitrine</b><span>veeg voor meer ${icon('chevron', 14)}</span></p>
        <div class="bullar">${cards}</div>
    </section>`;
}

function card(app, outing, featured) {
    const pack = packById(outing.id);
    const srs = app.state.srs;
    const n = buildPackRound(pack, srs).questions.length;
    return `<article class="uitje${featured ? ' featured' : ''}" aria-labelledby="ut-${outing.id}">
        <div class="ut-art">${scene(outing.id)}</div>
        <div class="ut-body">
            <h2 id="ut-${outing.id}">${esc(outing.title)}</h2>
            <p class="ut-sv" lang="sv">${esc(outing.sv)}</p>
            <p class="ut-blurb">${esc(BLURB[outing.id] || '')}</p>
            ${knownDots(pack, srs)}
            <button class="btn small ut-go" data-act="play-pack" data-pack="${esc(outing.id)}">${icon('play', 16)} Start <span class="vd-len">${n} vragen</span></button>
            ${featured ? vitrine(app.calendarDay()) : ''}
        </div>
    </article>`;
}

/** De overzichtspagina. */
export function renderUitjes(app) {
    const back = app.ui.tab === 'start' ? 'Start' : 'Quests';
    const bakery = OUTINGS.find(o => o.id === 'bageriet');
    const rest = OUTINGS.filter(o => o.id !== 'bageriet');
    return `<main class="page uitjes-page">
        <button class="btn soft small" data-act="close-sub" style="justify-self:start">${icon('close', 18)} ${back}</button>
        <h1>Uitjes in Österlen</h1>
        <p class="lede">Plekken om de hoek, elk met een kort rondje. De woorden komen daarna vanzelf terug bij Opfrissen.</p>
        ${card(app, bakery, true)}
        <h2 class="ut-h">Verder in Österlen</h2>
        <div class="uitjes-grid">${rest.map(o => card(app, o, false)).join('')}</div>
    </main>`;
}

/** Woorden die met dit rondje op drie dagen goed waren: hier zie je dat het werkt. */
function stuckHtml(ids) {
    const byId = new Map([...ITEMS, ...PACK_ITEMS].map(i => [i.id, i]));
    const named = ids.map(id => byId.get(id)).filter(i => i && ['noun', 'word'].includes(i.kind));
    if (!ids.length) {
        return '';
    }
    const show = named
        .slice(0, 3)
        .map(i => `<b lang="sv">${esc(expectedAnswer(i))}</b>`)
        .join(', ');
    return `<p class="pr-stuck">${ids.length === 1 ? '1 blijft' : `${ids.length} blijven`} nu echt hangen${show ? `: ${show}` : ''}</p>`;
}

/**
 * Beloning na een rondje van een uitje of feestdag: de scène, wat je nu
 * kunt en de woorden die nieuw waren.
 */
export function packReward(r, star) {
    const pack = packById(r.pack);
    const byId = new Map(PACK_ITEMS.map(i => [i.id, i]));
    const fresh = (r.newIds || []).map(id => byId.get(id)).filter(Boolean);
    const list = fresh.length
        ? `<ul class="pr-new" aria-label="Nieuw">${fresh
              .map(
                  it =>
                      `<li><b lang="sv">${esc(expectedAnswer(it))}</b><span>${esc(it.kind === 'form' ? it.prompt : it.nl)}</span></li>`
              )
              .join('')}</ul>`
        : '';
    let after = 'Lekker opgefrist.';
    if (r.type === 'daily') {
        const old = r.result.results.filter(x => x.phase === 'review' && x.ok && !x.retry).length;
        after = `${old ? `Ook ${old} ${old === 1 ? 'ouder woord of zin' : 'oudere woorden en zinnen'} opgehaald. ` : ''}${r.tomorrow ? `Morgen: ${esc(r.tomorrow)}.` : ''}`;
    } else if (fresh.length) {
        after = 'De nieuwe woorden komen de komende dagen terug bij Opfrissen.';
    }
    const title = pack.title.replace(/\s*\(.*\)\s*$/, '');
    return {
        sky: sceneSky(pack.id),
        art: `<div class="pr-art">${scene(pack.id)}<span class="pr-cleo">${cleo('happy', 92)}</span></div>`,
        head: esc(title),
        body: `<div class="bigstars">${[0, 1, 2].map(k => `<span>${star(k < r.result.stars, k === 1 ? 46 : 36)}</span>`).join('')}</div>
            <p class="pr-can">${esc(pack.canNow || `Nu kun je woorden en zinnen over ${title} gebruiken.`)}</p>
            ${list}
            ${stuckHtml(r.stuck || [])}
            <p class="muted">${after}</p>`
    };
}
