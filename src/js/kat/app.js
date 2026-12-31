/**
 * Svenska Kat: Cleo reist met August door de werelden.
 * Tabbladen: Start, Quests, Rabbla, Stats, Instellingen. Subpagina's: Uitjes, Kalender, Lezen.
 */

import { escapeHtml as esc } from '../utils/helpers.js';
import { ITEMS } from '../content/items.js';
import { PACK_ITEMS, packById } from '../content/packs.js';
import { WORLD_ART } from '../art/worlds.js';
import { cleo } from '../art/cleo.js';
import { sceneSky } from '../art/scenes.js';
import { toDay } from '../engine/dates.js';
import { buildChallenge, buildMaster, worldIndex } from '../engine/challenge.js';
import { buildPackRound } from '../engine/packs.js';
import { dueItems, sits } from '../engine/srs.js';
import { updateStreak, streakDays, chestLoot, levelFor } from '../engine/rewards.js';
import { createStore, addXp } from './store.js';
import { connect } from './sync.js';
import {
    WORLDS,
    CHEST_AFTER,
    CHALLENGES_PER_WORLD,
    worldById,
    currentWorld,
    pathDone,
    nextStep,
    stepsToNextPrize
} from './worlds.js';
import { startSession } from './session.js';
import { bumpQuest } from './quests.js';
import { RunScreen } from './run.js';
import { icon } from './ui/icons.js';
import { trackViewport, settle } from './ui/viewport.js';
import { chest, trophy } from './ui/props.js';
import {
    renderQuests,
    renderBeuken,
    renderStats,
    renderSettings,
    showsOnStart,
    SprintScreen,
    installTabs
} from './tabs.js';
import { renderUitjes, packReward } from './uitjes.js';
import { renderKalender } from './kalender.js';
import { vandaagHtml, uitjesChip, lezenChip, cleoOutfit, fitBadges } from './ui/vandaag.js';
import { renderLezen, lezenAction, lezenSubmit } from './lezen.js';
import { mineItems } from '../engine/lezen.js';
import { chestState } from '../engine/daily.js';
import {
    renderDaily,
    dailyRound,
    roundsToday,
    worldChips,
    placeOfDay,
    placeTomorrow,
    swapPlace
} from './dagelijks.js';
import { watchUpdates, updateBar } from './ui/update.js';

const TABS = [
    { id: 'start', label: 'Start', icon: 'home' },
    { id: 'quests', label: 'Quests', icon: 'quests' },
    { id: 'rabbla', label: 'Rabbla', icon: 'beuken' },
    { id: 'stats', label: 'Stats', icon: 'stats' },
    { id: 'settings', label: 'Instellingen', icon: 'settings' }
];

/** Subpagina's die je vanaf Start en Quests opent (#uitjes, #kalender, #lezen). */
const SUBS = { uitjes: renderUitjes, kalender: renderKalender, lezen: renderLezen };

const STAR = (on, size = 16) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" fill="${on ? '#f6c33b' : '#ffffff'}" stroke="${on ? '#d99a12' : '#cfc7b8'}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

export class KatApp {
    constructor(root) {
        this.root = root;
        this.store = createStore();
        this.ui = {
            tab: window.location.hash.replace('#', '') || 'start',
            viewWorld: null,
            overlay: null,
            beuken: null,
            sub: null
        };
        if (SUBS[this.ui.tab]) {
            this.ui.sub = this.ui.tab;
            this.ui.tab = 'quests';
        }
        if (!TABS.some(t => t.id === this.ui.tab)) {
            this.ui.tab = 'start';
        }
        this.account = null;
        this.store.subscribe(() => {
            if (!this.ui.overlay) {
                this.render();
            }
        });
        trackViewport();
        installTabs(this);
        root.addEventListener('click', e => this.onClick(e));
        root.addEventListener('submit', e => this.onSubmit(e));
        root.addEventListener('change', e => this.onChange(e));
        this.render();
        this.scrollToNow();
        this.connectAccount();
        watchUpdates(() => {
            this.updateReady = true;
            this.render();
        });
        // De app blijft op een telefoon dagen open staan. Bij terugkomst op
        // een andere dag hoort daar ook een andere plek bij.
        this.shownDay = this.today();
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && this.shownDay !== this.today()) {
                this.shownDay = this.today();
                this.render();
            }
        });
    }

    /** Alle werelden gehaald: Start toont dan elke dag een andere plek. */
    get finished() {
        return pathDone(this.state.path);
    }

    async connectAccount() {
        const acc = await connect();
        this.account = acc;
        if (acc && acc.user) {
            this.store.adopt(acc.saved);
            this.store.setRemote({ save: kat => acc.save(kat) });
            if (!this.store.get().name && acc.displayName) {
                this.store.update(s => ({ ...s, name: acc.displayName }));
            }
        }
        if (!this.ui.overlay) {
            this.render();
        }
    }

    get state() {
        return this.store.get();
    }

    today() {
        return toDay();
    }

    /**
     * De dag voor de feestdagkalender. Met ?datum=2026-12-13 in de adresbalk
     * kun je een andere dag bekijken; voortgang gebruikt altijd de echte dag.
     */
    calendarDay() {
        const m = /[?&]datum=(\d{4}-\d{2}-\d{2})/.exec(window.location.search);
        return m ? m[1] : toDay();
    }

    unlockedWorlds() {
        const now = worldIndex(currentWorld(this.state.path));
        return WORLDS.filter((w, i) => i <= now).map(w => w.id);
    }

    isCompressed(item) {
        if (!item.world) {
            return false;
        }
        const p = this.state.path[item.world];
        return !p || !p.master;
    }

    // ---------- rendering ----------

    render() {
        if (this.ui.overlay) {
            return;
        }
        const tab = this.ui.tab;
        let body;
        if (this.ui.sub) {
            body = SUBS[this.ui.sub](this);
        } else if (tab === 'quests') {
            body = renderQuests(this);
        } else if (tab === 'rabbla') {
            body = renderBeuken(this);
        } else if (tab === 'stats') {
            body = renderStats(this);
        } else if (tab === 'settings') {
            body = renderSettings(this);
        } else {
            body = this.renderStart();
        }
        this.root.innerHTML = `${this.updateReady ? updateBar() : ''}${body}
            <nav class="tabbar" aria-label="Hoofdmenu">${TABS.map(
                t =>
                    `<button data-tab="${t.id}" ${t.id === tab ? 'aria-current="page"' : ''}>${icon(t.icon)}<span>${t.label}</span></button>`
            ).join('')}</nav>`;
        fitBadges(this.root);
    }

    renderStart() {
        const s = this.state;
        const today = this.today();
        const worldId = this.ui.viewWorld || currentWorld(s.path);
        const world = worldById(worldId);
        const art = WORLD_ART[worldId];
        const prog = s.path[worldId];
        const step = nextStep(prog);
        const isCurrent = !this.finished && worldId === currentWorld(s.path);
        const done = prog.stars.length;

        const style = s.settings.style || 'mix';
        const styleBtn = (id, label, ic) =>
            `<button data-style="${id}" aria-pressed="${style === id}">${icon(ic, 16)}${label}</button>`;

        const styles = showsOnStart(s, 'vormen')
            ? `<div class="styles" role="group" aria-label="Kies de vorm">${styleBtn('mix', 'Mix', 'pencil')}${styleBtn('luister', 'Luisteren', 'headphones')}${styleBtn('pen', 'Pen', 'paper')}</div>`
            : '';
        const links = `${showsOnStart(s, 'uitjes') ? uitjesChip() : ''}${showsOnStart(s, 'lezen') ? lezenChip() : ''}`;
        const daily = this.finished && !this.ui.viewWorld;
        const streak = streakDays(s.streak, today);
        // Na een paar dagen weg geen nul in beeld: dat voelt als iets kwijt zijn.
        const streakChip =
            streak || !daily
                ? `<span class="chip"><span class="flame">${icon('flame', 20)}</span>${streak} ${streak === 1 ? 'dag' : 'dagen'}</span>`
                : '';
        const chips = `<div class="chips">
                    ${streakChip}
                    <span class="chip"><span class="bolt">${icon('bolt', 20)}</span>${s.xp.toLocaleString('nl-NL')} XP</span>
                    ${links && !daily ? `<span class="chip-links">${links}</span>` : ''}
                </div>`;

        if (daily) {
            const show = Object.fromEntries(
                ['vandaag', 'uitjes', 'lezen'].map(k => [k, showsOnStart(s, k)])
            );
            return renderDaily(this, { chips, styles, show });
        }

        const todayCard = `<div class="today" style="--world-accent:${art.accent || '#2e7d4f'};--world-sky:${art.sky}">
            <div class="thumb">${cleo('sit', 60, cleoOutfit(this))}</div>
            <div>
                <h2>${isCurrent ? `Vandaag: ${esc(world.title)}` : esc(world.title)}</h2>
                <div class="meta"><span>${done} van ${CHALLENGES_PER_WORLD}</span><div class="bar"><i style="width:${(done / CHALLENGES_PER_WORLD) * 100}%"></i></div></div>
            </div>
            ${isCurrent && step.type !== 'done' ? `<button class="btn" data-act="go">Verder</button>` : ''}
            ${isCurrent ? styles : ''}
        </div>`;

        const unlocked = this.unlockedWorlds();
        const switcher = this.finished
            ? worldChips(worldId)
            : unlocked.length > 1
              ? `<div class="world-switch" role="group" aria-label="Werelden">${WORLDS.map(
                    w =>
                        `<button data-world="${w.id}" aria-pressed="${w.id === worldId}" ${unlocked.includes(w.id) ? '' : 'disabled'}>${esc(w.title)}</button>`
                ).join('')}</div>`
              : '';

        return `<section class="start">
            <div class="start-top">
                ${chips}
                ${todayCard}
                ${showsOnStart(s, 'vandaag') ? vandaagHtml(this) : ''}
                ${switcher}
            </div>
            <div class="map">${this.mapHtml(worldId, art, prog, isCurrent)}</div>
        </section>`;
    }

    mapHtml(worldId, art, prog, isCurrent) {
        const step = nextStep(prog);
        const done = prog.stars.length;
        const left = (x, y) => `left:${(x / 390) * 100}%;top:${(y / 1500) * 100}%`;
        let challengeNo = 0;
        let chestNo = 0;
        let cleoAt = null;
        let callout = null;
        const prize = stepsToNextPrize(prog);

        const nodes = art.nodes.map(n => {
            if (n.type === 'challenge') {
                const idx = challengeNo++;
                const isDone = idx < done;
                const isNow = isCurrent && step.type === 'challenge' && step.index === idx;
                if (isNow) {
                    cleoAt = n;
                }
                const cls = isDone ? 'done' : isNow ? 'now' : 'locked';
                const stars = isDone
                    ? `<span class="stars">${[0, 1, 2].map(k => STAR(k < prog.stars[idx])).join('')}</span>`
                    : '';
                const inner = isDone
                    ? icon('check', 34)
                    : isNow
                      ? icon('play', 40)
                      : icon('lock', 26);
                const label = isNow ? '<span class="play-label">Speel</span>' : '';
                return `<button class="node ${cls}" style="${left(n.x, n.y)}" data-node="challenge" data-index="${idx}" aria-label="Challenge ${idx + 1}${isDone ? ', gehaald' : isNow ? ', speel nu' : ', nog dicht'}"><span class="dot">${inner}</span>${stars}${label}</button>`;
            }
            if (n.type === 'chest') {
                const c = chestNo++;
                const opened = prog.chests[c];
                const ready = isCurrent && step.type === 'chest' && step.index === c;
                if (
                    !opened &&
                    !ready &&
                    prize.prize === 'chest' &&
                    done < CHEST_AFTER[c] &&
                    !callout
                ) {
                    callout = {
                        n,
                        text: `nog ${prize.left} ${prize.left === 1 ? 'challenge' : 'challenges'}`
                    };
                }
                if (ready) {
                    cleoAt = n;
                }
                return `<button class="node ${ready ? 'prize-now' : ''}" style="${left(n.x, n.y)}" data-node="chest" data-index="${c}" aria-label="${opened ? 'Kist, al open' : ready ? 'Kist, maak open' : 'Kist'}"><span class="prop">${chest(opened, ready ? 84 : 68)}</span></button>`;
            }
            const earned = Boolean(prog.master);
            const ready = isCurrent && step.type === 'master';
            if (ready) {
                cleoAt = n;
            }
            if (!earned && !ready && prize.prize === 'master' && !callout) {
                callout = { n, text: `masterchallenge over ${prize.left}` };
            }
            return `<button class="node ${ready ? 'prize-now' : ''}" style="${left(n.x, n.y)}" data-node="master" aria-label="Masterchallenge${earned ? ', gehaald' : ready ? ', zou je het halen?' : ''}"><span class="prop">${trophy(earned, ready ? 92 : 76)}</span></button>`;
        });

        const cleoHtml = cleoAt
            ? `<div class="cleo-on-map" style="left:${((cleoAt.x + (cleoAt.x > 195 ? -88 : 88)) / 390) * 100}%;top:${(cleoAt.y / 1500) * 100}%">${cleo('sit', 92, cleoOutfit(this))}</div>`
            : '';
        const calloutHtml = callout
            ? `<div class="callout${this.ui.tuck ? ' tucked' : ''}" style="left:${(callout.n.x / 390) * 100}%;top:${((callout.n.y + 50) / 1500) * 100}%">${callout.text}</div>`
            : '';
        return `<div class="map-art" data-world="${worldId}">${art.svg}${nodes.join('')}${cleoHtml}${calloutHtml}</div>`;
    }

    scrollToNow() {
        const daily = this.ui.tab === 'start' && this.finished && !this.ui.viewWorld;
        if (this.ui.sub || daily) {
            window.scrollTo(0, 0);
            return;
        }
        window.requestAnimationFrame(() => {
            const el = this.root.querySelector('.node.now, .node.prize-now');
            if (el) {
                // Midden in het stuk kaart dat onder de vaste kop zichtbaar is.
                const top = this.root.querySelector('.start-top');
                const head = top ? top.offsetHeight : 0;
                const fade = top
                    ? parseFloat(window.getComputedStyle(top).getPropertyValue('--start-fade')) || 0
                    : 0;
                const free = window.innerHeight - head - 68;
                const r = el.getBoundingClientRect();
                const ideal = window.scrollY + r.top + r.height / 2 - head - free / 2;
                window.scrollTo(0, this.snapPastHead(ideal, head, fade, el));
            } else {
                window.scrollTo(0, document.body.scrollHeight);
            }
        });
    }

    /**
     * Schuift de scrollpositie zo weinig mogelijk, zodat geen knoop van het
     * pad half onder de rand van de vaste kop valt: elke knoop staat heel in
     * beeld of zit helemaal achter de kop, en de huidige blijft zichtbaar.
     * Past een wolkje ("nog 3 challenges") er dan niet heel bij, dan wacht
     * het onzichtbaar tot er gescrold wordt.
     */
    snapPastHead(ideal, head, fade, now) {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const clamp = y => Math.max(0, Math.min(max, y));
        const items = [...this.root.querySelectorAll('.map .node, .map .callout')].map(el => {
            const r = el.getBoundingClientRect();
            return { el, top: r.top + window.scrollY, bottom: r.bottom + window.scrollY };
        });
        const clean = (it, y) =>
            it.el === now
                ? it.top - y >= head && it.bottom - y <= window.innerHeight - 68
                : it.bottom - y <= head - fade || it.top - y >= head + 4;
        const nodes = items.filter(it => !it.el.classList.contains('callout'));
        const tries = [ideal, ...items.flatMap(it => [it.top - head - 4, it.bottom - head + fade])]
            .map(clamp)
            .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal));
        const y =
            tries.find(t => items.every(it => clean(it, t))) ??
            tries.find(t => nodes.every(it => clean(it, t))) ??
            clamp(ideal);
        // Onthouden in ui, zodat het ook na een nieuwe render (sync) zo blijft.
        this.ui.tuck = items.some(it => it.el.classList.contains('callout') && !clean(it, y));
        if (!this.ui.tuck) {
            this.root
                .querySelectorAll('.callout.tucked')
                .forEach(c => c.classList.remove('tucked'));
        } else {
            this.root.querySelectorAll('.map .callout').forEach(c => c.classList.add('tucked'));
            const show = () => {
                this.ui.tuck = false;
                this.root
                    .querySelectorAll('.callout.tucked')
                    .forEach(c => c.classList.remove('tucked'));
            };
            setTimeout(
                () => window.addEventListener('scroll', show, { once: true, passive: true }),
                200
            );
        }
        return y;
    }

    // ---------- spelen ----------

    play(kind = 'challenge', opts = {}) {
        const s = this.state;
        const today = this.today();
        let challenge;
        if (kind === 'challenge' && this.finished) {
            // Geen nieuwe challenges meer: elke startknop geeft het rondje van vandaag.
            challenge = dailyRound(this, opts.style);
        } else if (kind === 'ontdek') {
            challenge = opts.round;
        } else if (kind === 'pack') {
            const pack = packById(opts.pack);
            challenge = { ...buildPackRound(pack, s.srs), items: PACK_ITEMS };
        } else if (kind === 'master') {
            challenge = buildMaster({ items: ITEMS, srs: s.srs, world: opts.world });
        } else if (kind === 'refresh') {
            const byId = new Map([...ITEMS, ...PACK_ITEMS, ...mineItems(s)].map(i => [i.id, i]));
            const ids = dueItems(s.srs, today)
                .filter(id => byId.has(id))
                .slice(0, 10);
            challenge = {
                kind: 'refresh',
                style: 'mix',
                newIds: [],
                questions: ids
                    .map(id => ({
                        itemId: id,
                        kind: byId.get(id).kind,
                        phase: 'review',
                        mode: 'type'
                    }))
                    .map(q => ({
                        ...q,
                        mode: ['gap', 'form', 'truefalse', 'builder'].includes(q.kind)
                            ? q.kind
                            : 'type'
                    }))
            };
        } else {
            challenge = buildChallenge({
                items: ITEMS,
                srs: s.srs,
                today,
                lastScore: s.lastScore,
                style: opts.style || s.settings.style || 'mix'
            });
        }
        if (challenge.questions.length === 0) {
            this.toast('Alles is opgefrist. Cleo ligt te spinnen.');
            return;
        }
        this.ui.returnTab = opts.returnTab || null;
        const session = startSession(challenge, {
            today,
            isCompressed: it => this.isCompressed(it)
        });
        this.openOverlay(host => {
            const screen = new RunScreen(host, {
                session,
                items: challenge.items
                    ? [...ITEMS, ...challenge.items]
                    : [...ITEMS, ...PACK_ITEMS, ...mineItems(s)],
                store: this.store,
                onExit: left => this.leaveRun(challenge, left),
                onFinish: result => this.finishRun(challenge, result, opts)
            });
            screen.onAnswer = ({ q, mode }) => {
                if (q.phase === 'review' && q.ok && !q.retry) {
                    this.bump('reviews');
                }
                if (mode === 'listen' && q.ok) {
                    this.bump('listen');
                }
            };
            screen.onGuess = () => this.bump('guess');
        });
    }

    bump(id, by = 1) {
        this.store.update(s => {
            const xp = bumpQuest(s, this.today(), id, by);
            if (xp) {
                addXp(s, xp);
                this.questDone = (this.questDone || 0) + xp;
            }
            return s;
        });
    }

    /**
     * Halverwege stoppen. Bij rondjes en Opfrissen blijft bewaard wat je al
     * deed; een challenge van een wereld begint opnieuw, want daar hoort elk
     * nieuw woord bij een vaste plek op het pad.
     */
    leaveRun(challenge, left) {
        const keep = ['daily', 'pack', 'refresh'].includes(challenge.kind);
        const did = keep && Object.keys(left.srsChanges).length > 0;
        if (did) {
            this.store.update(s => {
                Object.assign(s.srs, left.srsChanges);
                addXp(s, left.xp);
                return s;
            });
        }
        this.closeOverlay();
        if (did) {
            this.toast('Wat je al deed, is bewaard.');
        }
    }

    finishRun(challenge, result, opts) {
        const today = this.today();
        const worldId = currentWorld(this.state.path);
        let passed = true;
        let cracked = 0;
        const before = this.state.srs;
        const stuck = Object.keys(result.srsChanges || {}).filter(
            id => sits(result.srsChanges[id]) && !sits(before[id])
        );
        this.store.update(s => {
            if (challenge.kind === 'ontdek') {
                // Ontdekken telt niet mee in het herhaalschema; we onthouden wat je kraakte.
                s.ontdek = s.ontdek || { cracked: {}, friends: {} };
                for (const r of result.results.filter(x => x.ok && !x.retry)) {
                    const bucket = r.itemId.startsWith('vv-') ? 'friends' : 'cracked';
                    s.ontdek[bucket][r.itemId] = today;
                }
                cracked = Object.keys(s.ontdek.cracked).length;
            } else {
                Object.assign(s.srs, result.srsChanges);
            }
            addXp(s, result.xp);
            s.streak = updateStreak(s.streak, today);
            if (challenge.kind === 'challenge') {
                s.lastScore = result.score;
                const p = s.path[worldId];
                if (p.stars.length < CHALLENGES_PER_WORLD) {
                    p.stars.push(result.stars);
                }
            } else if (challenge.kind === 'daily') {
                const d = s.daily || {};
                s.daily = {
                    ...d,
                    day: today,
                    rounds: roundsToday(this) + 1,
                    total: (d.total || 0) + 1
                };
            } else if (challenge.kind === 'master') {
                passed = result.score >= 0.7;
                if (passed) {
                    s.path[opts.world].master = { stars: result.stars, day: today };
                }
            }
            return s;
        });
        if (challenge.kind === 'challenge' || challenge.kind === 'daily') {
            this.bump('challenges');
            if (challenge.style === 'pen') {
                this.bump('pen');
            }
        }
        const questXp = this.questDone || 0;
        this.questDone = 0;
        this.showReward({
            type: challenge.kind,
            result,
            passed,
            questXp,
            cracked,
            friendsRound: challenge.kind === 'ontdek' && !challenge.ruleId,
            pack: opts.pack || challenge.packId || null,
            newIds: challenge.newIds || [],
            stuck,
            tomorrow: challenge.kind === 'daily' ? placeTomorrow() : '',
            world: opts.world || worldId
        });
    }

    /** Kist op het pad (index), of na drie dagrondjes (zonder index). */
    openChest(index = null) {
        const daily = index === null;
        const worldId = daily ? placeOfDay(this).id : currentWorld(this.state.path);
        const loot = chestLoot(`${worldId}-${index ?? 'dag'}-${this.state.xp}`);
        this.store.update(s => {
            if (daily) {
                s.daily.opened = (s.daily.opened || 0) + 1;
            } else {
                s.path[worldId].chests[index] = true;
            }
            if (loot.type === 'xp') {
                addXp(s, loot.amount);
            } else if (loot.type === 'tnt') {
                s.tnt += loot.amount;
            } else {
                s.stempels.push({ world: worldId, day: this.today() });
            }
            return s;
        });
        this.showReward({ type: 'chest', loot, world: worldId });
    }

    showReward(r) {
        const s = this.state;
        const today = this.today();
        const art = WORLD_ART[r.world] || WORLD_ART.volkstuin;
        const world = worldById(r.world) || packById(r.world);
        let pose = 'wave';
        let head;
        let body;
        let badge = '';
        let extra = '';
        let sky = art.sky;
        let backdrop = art.svg;
        // Een rondje op een plek: van een uitje, een feestdag of van vandaag.
        const atPlace = r.type === 'pack' || r.type === 'daily';
        if (r.type === 'chest') {
            pose = 'happy';
            if (!WORLD_ART[r.world]) {
                sky = sceneSky(r.world);
                backdrop = '';
            }
            head = 'De kist is open';
            body =
                r.loot.type === 'xp'
                    ? `<p class="loot">+${r.loot.amount} XP</p><p>Cleo vond het tussen de spullen van August.</p>`
                    : r.loot.type === 'tnt'
                      ? `<p class="loot">2 pootjes extra</p><p>Cleo mag nog twee keer een vraag van tafel tikken. Die komt later gewoon terug.</p>`
                      : `<p class="loot">Een stempel van ${esc(world.title)}</p><p>Voor in jullie reispaspoort bij Stats.</p>`;
            extra = chest(true, 96);
        } else if (r.type === 'ontdek') {
            pose = 'happy';
            badge = `+${r.result.xp} XP`;
            if (r.friendsRound) {
                head = 'Valse vrienden doorzien';
                body = `<div class="bigstars">${[0, 1, 2].map(k => `<span>${STAR(k < r.result.stars, k === 1 ? 64 : 50)}</span>`).join('')}</div>
                    <p>Ze lijken Nederlands, maar jij trapt er niet meer in.</p>`;
            } else {
                head = 'Code gekraakt';
                body = `<p class="loot">${r.cracked} ${r.cracked === 1 ? 'woord' : 'woorden'}</p>
                    <p>Zoveel Zweedse woorden heb je nu ontcijferd zonder dat je ze ooit leerde.</p>`;
            }
        } else if (atPlace) {
            const pr = packReward(r, STAR);
            pose = 'happy';
            badge = `+${r.result.xp + (r.questXp || 0)} XP`;
            ({ head, body, sky } = pr);
            extra = pr.art;
            backdrop = '';
        } else if (r.type === 'master' && r.passed) {
            pose = 'happy';
            head = `${esc(world.title)} gehaald`;
            badge = `+${r.result.xp} XP`;
            body = `<div class="bigstars">${[0, 1, 2].map(k => `<span>${STAR(k < r.result.stars, k === 1 ? 64 : 50)}</span>`).join('')}</div>
                <p>${esc(world.canNow)}</p>
                ${this.finished ? '<p>Dat waren alle werelden. Vanaf nu is Cleo elke dag ergens anders, en jij kunt mee.</p>' : ''}`;
            extra = trophy(true, 96);
        } else if (r.type === 'master') {
            pose = 'sit';
            head = 'Bijna gehaald';
            badge = `+${r.result.xp} XP`;
            body = `<p>Wat nog niet bleef hangen, komt de komende dagen vanzelf terug. Daarna nog een keer?</p>`;
        } else {
            head = r.type === 'refresh' ? 'Opgefrist' : 'Challenge klaar';
            badge = `+${r.result.xp + (r.questXp || 0)} XP`;
            const prog = s.path[r.world];
            const prize = stepsToNextPrize(prog);
            const next = nextStep(prog);
            const done = prog.stars.length;
            const target = done + prize.left;
            const from = [0, ...CHEST_AFTER].filter(n => n < target).pop() || 0;
            const prizePct = Math.round(((done - from) / Math.max(1, target - from)) * 100);
            const ahead =
                next.type === 'done'
                    ? 'Wat nog niet bleef hangen, komt vanzelf terug.'
                    : next.type === 'chest'
                      ? 'Er staat een kist voor je klaar.'
                      : next.type === 'master'
                        ? 'De masterchallenge staat klaar. Zou je het halen?'
                        : `Nog ${prize.left} ${prize.left === 1 ? 'challenge' : 'challenges'} tot de ${prize.prize === 'chest' ? 'kist' : 'trofee'}.`;
            body = `<div class="bigstars">${[0, 1, 2].map(k => `<span>${STAR(k < r.result.stars, k === 1 ? 64 : 50)}</span>`).join('')}</div>
                ${
                    next.type === 'challenge'
                        ? `<div class="next-prize">${prize.prize === 'chest' ? chest(false, 44) : trophy(false, 44)}<div>${ahead}<div class="bar"><i style="width:${prizePct}%"></i></div></div></div>`
                        : `<p>${ahead}</p>`
                }
                ${r.questXp ? '<p>Er is ook een dagquest af.</p>' : ''}`;
        }
        const lvl = levelFor(s.xp);
        this.openOverlay(host => {
            host.innerHTML = `<section class="reward${atPlace ? ' reward-pack' : ''}" style="--world-sky:${sky}">
                <div class="reward-art">${backdrop}</div>
                <div class="modal" role="dialog" aria-labelledby="reward-title">
                    ${badge ? `<span class="xp-badge">${badge}</span>` : ''}
                    ${extra ? `<div>${extra}</div>` : ''}
                    ${atPlace ? '' : cleo(pose, 150)}
                    <h2 id="reward-title">${head}</h2>
                    ${body}
                    <div class="chips" style="justify-content:center">
                        <span class="chip"><span class="flame">${icon('flame', 20)}</span>${streakDays(s.streak, today)} ${streakDays(s.streak, today) === 1 ? 'dag' : 'dagen'}</span>
                        <span class="chip"><span class="bolt">${icon('bolt', 20)}</span>${s.xp.toLocaleString('nl-NL')} XP · level ${lvl.level}</span>
                    </div>
                    <button class="btn wide" data-act="reward-done">Verder</button>
                </div>
            </section>`;
            host.querySelector('[data-act="reward-done"]').focus();
            host.addEventListener('click', e => {
                if (e.target.closest('[data-act="reward-done"]')) {
                    this.closeOverlay();
                }
            });
        });
    }

    openOverlay(build) {
        settle();
        this.ui.overlay = true;
        this.root.innerHTML = '';
        const host = document.createElement('div');
        this.root.append(host);
        window.scrollTo(0, 0);
        build(host);
    }

    closeOverlay() {
        settle();
        this.ui.overlay = null;
        this.ui.tab = this.ui.returnTab || 'start';
        this.ui.returnTab = null;
        this.render();
        this.scrollToNow();
    }

    toast(text) {
        const t = document.createElement('div');
        t.className = 'toast';
        t.setAttribute('role', 'status');
        t.textContent = text;
        document.body.append(t);
        setTimeout(() => t.remove(), 2600);
    }

    // ---------- events ----------

    onClick(e) {
        if (this.ui.overlay) {
            return;
        }
        const t = e.target.closest('button');
        if (!t) {
            return;
        }
        if (t.dataset.tab) {
            this.ui.tab = t.dataset.tab;
            this.ui.beuken = null;
            this.ui.codekraker = false;
            this.ui.rule = null;
            this.ui.sub = null;
            if (t.dataset.tab === 'start' && this.finished) {
                this.ui.viewWorld = null;
            }
            window.history.replaceState(null, '', `#${t.dataset.tab}`);
            this.render();
            window.scrollTo(0, 0);
            if (t.dataset.tab === 'start') {
                this.scrollToNow();
            }
            return;
        }
        if (t.dataset.world) {
            this.ui.viewWorld = t.dataset.world;
            this.render();
            this.scrollToNow();
            return;
        }
        if (t.dataset.style) {
            this.store.update(s => {
                s.settings.style = t.dataset.style;
                return s;
            });
            return;
        }
        if (t.dataset.node) {
            this.onNode(t.dataset.node, Number(t.dataset.index));
            return;
        }
        const act = t.dataset.act;
        if (act === 'go') {
            this.goNext();
        } else if (act === 'to-today') {
            this.ui.viewWorld = null;
            this.render();
            this.scrollToNow();
        } else if (act === 'swap') {
            swapPlace(this, t.dataset.id);
            this.render();
            window.scrollTo(0, 0);
        } else if (act === 'update') {
            window.location.reload();
        } else if (act === 'refresh') {
            this.play('refresh');
        } else if (act === 'play-style') {
            this.play('challenge', { style: t.dataset.value });
        } else if (act === 'sprint') {
            this.openOverlay(host => new SprintScreen(host, this));
        } else if (['open-sub', 'close-sub', 'play-pack', 'kal-open'].includes(act)) {
            this.onSub(act, t);
        } else if (act && act.startsWith('lees-')) {
            lezenAction(this, act, t);
        } else if (this.tabAction) {
            this.tabAction(act, t, e);
        }
    }

    /** Uitjes en kalender: openen, sluiten, een rondje starten. */
    onSub(act, t) {
        if (act === 'play-pack') {
            this.play('pack', { pack: t.dataset.pack, returnTab: this.ui.tab });
            return;
        }
        if (act === 'kal-open') {
            this.ui.kalOpen = this.ui.kalOpen === t.dataset.id ? null : t.dataset.id;
            this.render();
            return;
        }
        this.ui.sub = act === 'open-sub' ? t.dataset.sub : null;
        this.ui.kalOpen = act === 'open-sub' ? t.dataset.open || null : null;
        window.history.replaceState(null, '', `#${this.ui.sub || this.ui.tab}`);
        this.render();
        this.scrollToNow();
    }

    goNext() {
        if (this.finished) {
            if (chestState(this.state.daily).ready) {
                this.openChest();
            } else {
                this.play('challenge');
            }
            return;
        }
        const worldId = currentWorld(this.state.path);
        const step = nextStep(this.state.path[worldId]);
        if (step.type === 'chest') {
            this.openChest(step.index);
        } else if (step.type === 'master') {
            this.play('master', { world: worldId });
        } else if (step.type === 'challenge') {
            this.play('challenge');
        }
    }

    onNode(type, index) {
        const worldId = this.ui.viewWorld || currentWorld(this.state.path);
        if (this.finished || worldId !== currentWorld(this.state.path)) {
            this.toast('Deze wereld is al gehaald. Opfrissen kan bij Quests.');
            return;
        }
        const step = nextStep(this.state.path[worldId]);
        if (type === step.type && (type === 'master' || step.index === index)) {
            this.goNext();
        } else if (type === 'challenge' && index < this.state.path[worldId].stars.length) {
            this.toast('Al gehaald. De stof komt vanzelf terug als het tijd is.');
        } else {
            this.toast('Eerst de challenges ervoor.');
        }
    }

    onSubmit(e) {
        if (e.target.dataset.form === 'lees-bewaar') {
            lezenSubmit(this, e);
            return;
        }
        if (this.formAction) {
            this.formAction(e);
        }
    }

    onChange(e) {
        if (this.changeAction) {
            this.changeAction(e);
        }
    }
}
