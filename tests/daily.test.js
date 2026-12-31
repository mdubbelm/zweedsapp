import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { ITEMS } from '../src/js/content/items.js';
import { PACK_ITEMS } from '../src/js/content/packs.js';
import { OUTINGS } from '../src/js/content/uitjes.js';
import {
    buildDaily,
    chestState,
    pickPlace,
    rotate,
    ROUND_SIZE,
    SHORT_SIZE
} from '../src/js/engine/daily.js';
import { addDays, toDay } from '../src/js/engine/dates.js';
import { WORLDS, pathDone, currentWorld } from '../src/js/kat/worlds.js';
import { freshState, merge } from '../src/js/kat/store.js';
import { placeOfDay, placeTomorrow } from '../src/js/kat/dagelijks.js';
import { KatApp } from '../src/js/kat/app.js';

const ALL = [...ITEMS, ...PACK_ITEMS];
const TODAY = toDay();

const record = (due, lastSeen = addDays(due, -8)) => ({
    learned: lastSeen,
    step: 2,
    due,
    correctDays: [lastSeen],
    lastSeen,
    misses: 0
});

/** Speelstand met alle werelden gehaald. due: vervaldag van alle geleerde stof. */
function finishedState({ due = addDays(TODAY, -3), items = ITEMS } = {}) {
    const s = freshState();
    for (const w of WORLDS) {
        s.path[w.id] = {
            stars: Array(8).fill(3),
            chests: [true, true],
            master: { stars: 3, day: '2026-12-20' }
        };
    }
    s.srs = Object.fromEntries(items.map(i => [i.id, record(due)]));
    s.xp = 4000;
    s.settings.voice = false;
    return s;
}

describe('het rondje van vandaag', () => {
    const place = OUTINGS[0];
    const build = (srs, extra) =>
        buildDaily({ place, items: ALL, srs, today: TODAY, ...extra });

    it('mengt nieuwe woorden van de plek met wat aan de beurt is', () => {
        const srs = Object.fromEntries(ITEMS.slice(0, 10).map(i => [i.id, record(TODAY)]));
        const r = build(srs);
        expect(r.newIds).toHaveLength(3);
        expect(r.newIds.every(id => place.items.some(i => i.id === id))).toBe(true);
        expect(r.questions).toHaveLength(ROUND_SIZE);
        // Elk nieuw woord: eerst de kaart, later zonder.
        for (const id of r.newIds) {
            expect(r.questions.filter(q => q.itemId === id).map(q => q.phase)).toEqual([
                'card',
                'recall'
            ]);
        }
    });

    it('geeft minder nieuw als er veel te herhalen ligt', () => {
        const r = build(finishedState().srs);
        expect(r.newIds).toHaveLength(2);
        expect(r.reviewCount).toBe(6);
    });

    it('is nooit leeg, ook niet als alles gezien is en niets aan de beurt', () => {
        const r = build(finishedState({ due: addDays(TODAY, 20), items: ALL }).srs);
        expect(r.newIds).toEqual([]);
        expect(r.questions).toHaveLength(ROUND_SIZE);
    });

    it('laat records van onbekende woorden liggen', () => {
        const srs = { 'weggehaald-woord': record('2026-01-01') };
        expect(build(srs).questions.some(q => q.itemId === 'weggehaald-woord')).toBe(false);
    });

    it('luisteren en pen werken ook in het dagrondje', () => {
        const srs = finishedState().srs;
        const pen = build(srs, { style: 'pen' }).questions.filter(q => q.phase !== 'card');
        expect(pen.every(q => q.mode === 'pen')).toBe(true);
        expect(build(srs, { style: 'luister' }).questions.some(q => q.mode === 'listen')).toBe(
            true
        );
    });
});

describe('de plek van vandaag', () => {
    beforeEach(() => localStorage.clear());

    it('is een jaar lang nooit twee dagen dezelfde, ook als je niet speelt', () => {
        const state = finishedState();
        let day = '2027-01-01';
        let before = null;
        const seen = new Set();
        for (let i = 0; i < 365; i++) {
            const place = placeOfDay({ calendarDay: () => day, state });
            expect(place.id, day).not.toBe(before);
            before = place.id;
            seen.add(place.id);
            day = addDays(day, 1);
        }
        expect(seen.size).toBeGreaterThan(20);
    });

    it('wisselt ook nog als alle uitjes en feestdagen al gezien zijn', () => {
        const state = finishedState({ items: ALL });
        let before = null;
        for (let i = 0; i < 60; i++) {
            const place = placeOfDay({ calendarDay: () => addDays('2027-02-20', i), state });
            expect(place.id).not.toBe(before);
            before = place.id;
        }
    });

    it('blijft binnen een dag gelijk, ook als er intussen woorden bij komen', () => {
        const state = finishedState();
        const app = { calendarDay: () => '2027-03-02', state };
        const place = placeOfDay(app);
        place.items.forEach(i => (state.srs[i.id] = record(TODAY)));
        expect(placeOfDay(app).id).toBe(place.id);
    });

    it('op een feestdag is het die feestdag', () => {
        const state = finishedState();
        const at = day => placeOfDay({ calendarDay: () => day, state }).id;
        expect(at('2026-12-31')).toBe('nyarsafton');
        expect(at('2027-12-13')).toBe('lucia');
    });

    it('valt terug op een uitje als er verder niets te kiezen is', () => {
        const srs = finishedState({ items: ALL }).srs;
        expect(OUTINGS).toContain(pickPlace({ day: TODAY, srs, outings: OUTINGS }));
    });

    it('rotate geeft op opeenvolgende dagen iets anders', () => {
        const list = ['a', 'b', 'c'];
        expect(rotate(list, '2026-05-01')).not.toEqual(rotate(list, '2026-05-02'));
        expect(new Set(rotate(list, '2025-05-01', 2)).size).toBe(2);
    });
});

describe('Start na de laatste wereld', () => {
    let root;
    let app;
    const open = (state, query = '') => {
        window.history.replaceState(null, '', `/zweedsapp/${query}#start`);
        localStorage.clear();
        localStorage.setItem('svenska-kat-v2', JSON.stringify(state));
        document.body.innerHTML = '<div id="app"></div>';
        root = document.getElementById('app');
        app = new KatApp(root);
    };
    const click = sel =>
        root.querySelector(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    beforeEach(() => open(finishedState()));

    it('toont een plek met een speelknop, niet Vogels kijken', () => {
        const title = root.querySelector('.dag h1').textContent;
        expect(title).not.toContain('Vogels');
        expect(root.querySelector('.dag [data-act="go"]')).not.toBeNull();
        expect(root.querySelector('.map')).toBeNull();
    });

    it('elke startknop geeft een vol rondje', () => {
        for (const sel of ['[data-act="go"]', '[data-value="luister"]', '[data-value="pen"]']) {
            open(finishedState());
            if (sel !== '[data-act="go"]') {
                click('[data-tab="quests"]');
            }
            let round = null;
            app.openOverlay = build => {
                const host = document.createElement('div');
                build(host);
                round = host.querySelector('[role="progressbar"]');
            };
            click(sel);
            expect(round, sel).not.toBeNull();
        }
    });

    it('na een rondje: beloning, geteld voor vandaag, en morgen iets anders', () => {
        const spied = app.finishRun.bind(app);
        click('[data-act="go"]');
        expect(root.querySelector('.run')).not.toBeNull();
        const round = { kind: 'daily', packId: placeOfDay(app).id, newIds: [] };
        spied(round, { score: 1, stars: 3, xp: 90, srsChanges: {}, results: [] }, {});
        expect(root.querySelector('.reward').textContent).toContain(`Morgen: ${placeTomorrow()}`);
        click('[data-act="reward-done"]');
        expect(app.state.daily).toEqual({ day: TODAY, rounds: 1, total: 1, opened: 0 });
        expect(root.querySelector('.dag-klaar').textContent).toContain('1 rondje gespeeld');
        expect(root.querySelector('[data-act="go"]').textContent).toContain('Nog een rondje');
    });

    it('een gehaalde wereld bekijken en terug naar vandaag', () => {
        click('[data-world="vogels"]');
        expect(root.querySelector('.today h2').textContent).toBe('Vogels kijken');
        expect(root.querySelector('.map')).not.toBeNull();
        click('[data-act="to-today"]');
        expect(root.querySelector('.dag')).not.toBeNull();
        click('[data-world="camper"]');
        click('[data-tab="start"]');
        expect(root.querySelector('.dag')).not.toBeNull();
    });

    it('de extra knoppen op Start doen het', () => {
        for (let i = 0; i < 5; i++) {
            const query = `?datum=${addDays('2027-01-15', i)}`;
            open(finishedState(), query);
            const n = root.querySelectorAll('.dag-page .list .row').length;
            expect(n).toBe(2);
            for (let k = 0; k < n; k++) {
                open(finishedState(), query);
                root.querySelectorAll('.dag-page .list .row')[k].dispatchEvent(
                    new MouseEvent('click', { bubbles: true })
                );
                expect(root.querySelector('.dag'), `${query} ${k}`).toBeNull();
            }
        }
    });

    it('je kunt zelf een andere plek kiezen en weer terug', () => {
        const first = placeOfDay(app).id;
        const other = root.querySelector('[data-act="swap"]').dataset.id;
        click(`[data-act="swap"][data-id="${other}"]`);
        expect(placeOfDay(app).id).toBe(other);
        click(`[data-act="swap"][data-id="${first}"]`);
        expect(placeOfDay(app).id).toBe(first);
    });

    it('wat als morgen op het scherm staat, klopt de volgende dag', () => {
        const at = day => ({ calendarDay: () => day, state: finishedState() });
        for (let i = 0; i < 40; i++) {
            const day = addDays('2027-04-01', i);
            placeOfDay(at(day));
            const said = placeTomorrow();
            expect(placeOfDay(at(addDays(day, 1))).title.startsWith(said), day).toBe(true);
        }
    });

    it('na drie rondjes staat er een kist, en die gaat maar een keer open', () => {
        const s = finishedState();
        s.daily = { day: TODAY, rounds: 1, total: 3, opened: 0 };
        open(s);
        expect(root.querySelector('[data-act="go"]').textContent).toContain('kist');
        click('[data-act="go"]');
        expect(root.querySelector('.reward').textContent).toContain('De kist is open');
        click('[data-act="reward-done"]');
        expect(root.querySelector('.dag-kist').textContent).toContain('Nog 3 rondjes');
        expect(chestState({ total: 4, opened: 1 })).toEqual({ ready: false, into: 1, left: 2 });
    });

    it('een stempel van een uitje staat gewoon in het reispaspoort', () => {
        const s = finishedState();
        s.stempels = [{ world: 'kivik', day: TODAY }];
        open(s);
        click('[data-tab="stats"]');
        expect(root.textContent).toContain('1 stempel: Naar Kivik');
    });

    it('na een paar dagen weg: welkom, een kort rondje en geen 0 dagen', () => {
        const s = finishedState();
        s.streak = { count: 12, last: addDays(TODAY, -9) };
        open(s);
        expect(root.querySelector('.dag').textContent).toContain('Fijn dat je er bent');
        expect(root.querySelector('.chips').textContent).not.toMatch(/\b0 dagen/);
        const r = buildDaily({
            place: OUTINGS[0],
            items: ALL,
            srs: s.srs,
            today: TODAY,
            size: SHORT_SIZE
        });
        expect(r.questions).toHaveLength(SHORT_SIZE);
        expect(r.newIds).toHaveLength(1);
    });

    it('halverwege stoppen bewaart wat je al deed, zonder dat het rondje telt', () => {
        const id = ITEMS[0].id;
        const xp = app.state.xp;
        const rec = record(addDays(TODAY, 8), TODAY);
        app.leaveRun({ kind: 'daily' }, { srsChanges: { [id]: rec }, xp: 25 });
        expect(app.state.srs[id].lastSeen).toBe(TODAY);
        expect(app.state.xp).toBe(xp + 25);
        expect(app.state.daily.total).toBe(0);
        // Een challenge van een wereld begint wel opnieuw.
        app.leaveRun({ kind: 'challenge' }, { srsChanges: { [id]: rec }, xp: 25 });
        expect(app.state.xp).toBe(xp + 25);
    });

    it('laat zien welke woorden nu blijven hangen', () => {
        const noun = ITEMS.find(i => i.kind === 'noun');
        const rec = { ...record(TODAY), correctDays: ['2026-12-01', '2026-12-05', TODAY] };
        app.finishRun(
            { kind: 'daily', packId: placeOfDay(app).id, newIds: [] },
            { score: 1, stars: 3, xp: 9, srsChanges: { [noun.id]: rec }, results: [] },
            {}
        );
        expect(root.querySelector('.pr-stuck').textContent).toContain(noun.sv);
    });

    it('samen sparen is weg, ook met een oude spaarpot in de opslag', () => {
        const s = finishedState();
        s.rewards = [{ id: 'r1', title: 'Weekend weg', cost: 500, claimed: false }];
        open(s);
        for (const tab of ['start', 'stats', 'settings']) {
            click(`[data-tab="${tab}"]`);
            expect(root.textContent, tab).not.toMatch(/sparen|gespaard|spaardoel|Weekend weg/i);
        }
    });

    it('na Opfrissen staat er geen "Nog 0 challenges"', () => {
        app.showReward({
            type: 'refresh',
            result: { xp: 10, stars: 3, results: [] },
            world: 'vogels'
        });
        expect(root.textContent).toContain('Opgefrist');
        expect(root.textContent).not.toContain('Nog 0');
    });

    it('zolang er een wereld open is, blijft het pad het startscherm', () => {
        const s = finishedState();
        s.path.vogels.master = null;
        open(s);
        expect(pathDone(app.state.path)).toBe(false);
        expect(root.querySelector('.map')).not.toBeNull();
        expect(root.querySelector('.today h2').textContent).toBe('Vandaag: Vogels kijken');
    });

    it('komt er een wereld bij, dan gaat het pad daar verder', () => {
        const saved = finishedState();
        delete saved.path.vogels;
        const state = merge(freshState(), saved);
        expect(pathDone(state.path)).toBe(false);
        expect(currentWorld(state.path)).toBe('vogels');
    });
});

describe('versie', () => {
    it('Instellingen toont het versienummer, en het staat in de changelog', () => {
        const { version } = JSON.parse(readFileSync('./package.json', 'utf8'));
        window.history.replaceState(null, '', '/zweedsapp/#settings');
        document.body.innerHTML = '<div id="app"></div>';
        const app = new KatApp(document.getElementById('app'));
        expect(app.root.textContent).toContain(`Versie ${version}`);
        const top = /## \[(\d+\.\d+\.\d+)\]/.exec(readFileSync('./CHANGELOG.md', 'utf8'));
        expect(top[1]).toBe(version);
    });

    it('een nieuwe versie neemt het meteen over, anders komt de melding nooit', () => {
        const config = readFileSync('./vite.config.js', 'utf8');
        expect(config).toContain('skipWaiting: true');
        expect(config).toContain('clientsClaim: true');
    });

    it('de melding staat boven de pagina, en niet tijdens een rondje', () => {
        window.history.replaceState(null, '', '/zweedsapp/#start');
        document.body.innerHTML = '<div id="app"></div>';
        const app = new KatApp(document.getElementById('app'));
        app.updateReady = true;
        app.render();
        expect(app.root.querySelector('[data-act="update"]')).not.toBeNull();
        app.play('challenge');
        app.render();
        expect(app.root.querySelector('[data-act="update"]')).toBeNull();
    });
});
