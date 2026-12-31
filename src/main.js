/**
 * Svenska Kat - Main Entry Point
 * Cleo reist met August door de werelden, en daarna elke dag ergens anders heen.
 */

import './styles/kat.css';
import { KatApp } from './js/kat/app.js';

document.addEventListener('DOMContentLoaded', () => {
    window.katApp = new KatApp(document.getElementById('app'));
});
