/**
 * Koppeling met het bestaande Supabase-account.
 * Schrijft alleen het veld `kat` in stats; de rest van de rij blijft zoals hij was.
 */

import { initSupabase, isSupabaseEnabled } from '../services/supabase.js';
import { checkAuth } from '../services/auth.js';
import { loadUserData, saveUserData } from '../services/data.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/constants.js';

/** Is de server echt bereikbaar? Een verwijderd project geeft anders een inlogscherm dat niets doet. */
async function reachable() {
    try {
        const ctrl = new window.AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4000);
        const res = await window.fetch(`${SUPABASE_URL}/auth/v1/health`, {
            headers: { apikey: SUPABASE_ANON_KEY },
            signal: ctrl.signal
        });
        clearTimeout(timer);
        return res.ok;
    } catch {
        return false;
    }
}

export async function connect() {
    try {
        await initSupabase();
        if (!isSupabaseEnabled() || !(await reachable())) {
            return null;
        }
        const { user } = await checkAuth();
        if (!user) {
            return { user: null };
        }
        const loaded = await loadUserData(user.id);
        let row = loaded;
        return {
            user,
            saved: loaded.stats && loaded.stats.kat ? loaded.stats.kat : null,
            displayName: loaded.stats ? loaded.stats.displayName : '',
            async save(kat) {
                row = { ...row, stats: { ...row.stats, kat, displayName: row.stats.displayName } };
                await saveUserData(user.id, row.stats, row.completedPhrases, row.phraseHistory);
            }
        };
    } catch (error) {
        console.error('Sync niet beschikbaar:', error);
        return null;
    }
}
