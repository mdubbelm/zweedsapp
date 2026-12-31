import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const { version } = JSON.parse(readFileSync('./package.json', 'utf8'));

export default defineConfig({
    // Zelfde versienummer als vite.config.js bij het bouwen invult.
    define: { __APP_VERSION__: JSON.stringify(version) },
    test: {
        environment: 'jsdom',
        include: ['tests/**/*.test.js', 'tests/**/*.spec.js'],
        coverage: {
            provider: 'v8',
            reporter: ['text', 'html', 'lcov'],
            reportsDirectory: './coverage',
            include: ['src/js/**/*.js'],
            exclude: ['src/js/app.js']
        },
        testTimeout: 10000,
        setupFiles: ['./tests/setup.js']
    }
});
