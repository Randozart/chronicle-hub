// Exercise the actual guest hydration callback while React state commits are deferred.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const root = path.resolve(__dirname, '..');
const runtimeRequire = fs.existsSync(path.join(root, 'node_modules/typescript'))
    ? require
    : createRequire(path.join(root, '.next/standalone/Desktop/Projects/Chronicle Hub/chronicle-hub/package.json'));
const ts = runtimeRequire('typescript');
const source = fs.readFileSync(path.join(root, 'src/components/GameHub.tsx'), 'utf8');
const tree = ts.createSourceFile('GameHub.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

// Locate callbacks through the TS parser so the regression executes current source.
function findCallbacks() {
    let hydration;
    let showEvent;
    const visit = node => {
        if (ts.isCallExpression(node) && node.expression.getText(tree) === 'useEffect') {
            const body = node.arguments[0];
            if (body && body.getText(tree).includes('Guest load error')) hydration = body;
        }
        if (ts.isVariableDeclaration(node) && node.name.getText(tree) === 'showEvent') {
            showEvent = node.initializer.arguments[0];
        }
        ts.forEachChild(node, visit);
    };
    visit(tree);
    assert.ok(hydration && showEvent, 'Guest hydration and event-opening callbacks must exist');
    return { hydration, showEvent };
}

// Compile only the located callback; imported UI and DOM rendering are outside this test.
function compile(callback, context) {
    const js = ts.transpileModule('(' + callback.getText(tree) + ')', {
        compilerOptions: { target: ts.ScriptTarget.ES2022 }
    }).outputText;
    return vm.runInContext(js, context);
}

// Keep character null until the callback finishes, matching React's state batching.
async function runScenario({ savedEvent = '', menu = false, eligible = true } = {}) {
    const opened = [];
    const errors = [];
    const pendingCharacters = [];
    const first = { id: 'the_epitaph', text: 'Opening prose', autofire_if: '$intro_done <= 0' };
    const saved = { characterId: 'guest_regression', currentLocationId: 'office',
        currentStoryletId: savedEvent, qualities: {}, equipment: {} };
    const context = vm.createContext({
        isGuestMode: true, character: null,
        props: { storyId: 'sodium_wisp', isMenu: menu, initialCharacter: null,
            locations: { office: { id: 'office' } }, settings: {}, qualityDefs: {}, storyletDefs: { the_epitaph: first } },
        localStorage: { getItem: () => JSON.stringify(saved) },
        setCharacter: value => pendingCharacters.push(value), setLocation() {},
        setActiveEvent: value => opened.push(value), setActiveResolution() {}, setEventSource() {}, setIsLoading() {},
        GameEngine: class {}, findEligibleAutofire: () => eligible ? first : null,
        fetch: async () => ({ ok: true, json: async () => first }),
        console: { error: (...args) => errors.push(args) }
    });
    const callbacks = findCallbacks();
    context.showEvent = compile(callbacks.showEvent, context);
    compile(callbacks.hydration, context)();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(errors.length, 0, 'Hydration must not hide an exception');
    return { opened, pendingCharacters };
}

// Cover the initial race and the guards protecting an existing event or menu.
async function main() {
    const fresh = await runScenario();
    assert.equal(fresh.pendingCharacters.length, 1);
    assert.equal(fresh.opened[0]?.id, 'the_epitaph', 'Fresh guest must open the first eligible storylet before state commits');
    assert.equal((await runScenario({ savedEvent: 'existing_scene' })).opened.length, 0);
    const menu = await runScenario({ menu: true });
    assert.equal(menu.opened.length, 0);
    assert.equal(menu.pendingCharacters.length, 0);
    assert.equal((await runScenario({ eligible: false })).opened.length, 0);
    console.log('Guest bootstrap regression: 4 scenarios passed. React DOM/browser rendering is not covered.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
