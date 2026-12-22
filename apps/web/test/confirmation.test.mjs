import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { URL, URLSearchParams } from 'node:url';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as client from '../app/fidelite/client.ts';

const origin = 'http://127.0.0.1:3404';
const apiOrigin = 'http://127.0.0.1:4404';
const page = origin + '/fidelite/confirmer';
const token = Buffer.alloc(32, 1).toString('base64url');
const program = '9f396746-98fa-4c54-b345-58909ddb896f';
const valid = '#' + new URLSearchParams({ token, programme: program });
const source = ts.transpileModule(
  readFileSync(
    new URL('../app/fidelite/confirmer/confirmation.tsx', import.meta.url),
    'utf8',
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  },
).outputText;

// Drive the component's effects and state without a browser or a live API.
function setup(t, hash = '') {
  const window = new globalThis.EventTarget();
  window.location = new URL(page + hash);
  const replacements = [];
  window.history = {
    replaceState(_state, _title, path) {
      window.location = new URL(path, window.location);
      replacements.push(window.location.href);
    },
  };
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () => new globalThis.Response(null, { status: 204 }),
  );
  const navigations = [];
  const hooks = [];
  let index = 0;
  let effect;
  const react = {
    useState(initial) {
      const slot = index++;
      if (!(slot in hooks)) hooks[slot] = initial;
      return [
        hooks[slot],
        (value) => {
          hooks[slot] = value;
        },
      ];
    },
    useRef(initial) {
      const slot = index++;
      return (hooks[slot] ??= { current: initial });
    },
    useEffect(callback) {
      effect = callback;
    },
  };
  const element = (type, props) => ({ type, props });
  const modules = {
    react,
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'next/link': { default: 'link' },
    'next/navigation': {
      useRouter: () => ({ replace: (path) => navigations.push(path) }),
    },
    '../../_auth/shell': { Feedback: 'feedback' },
    '../client': client,
  };
  const exports = {};
  runInNewContext(source, {
    exports,
    require: (name) => modules[name],
    window,
    URLSearchParams,
  });

  function render() {
    index = 0;
    return exports.Confirmation({ origin: apiOrigin });
  }
  function find(node, type) {
    if (!node) return;
    if (node.type === type) return node.props;
    for (const child of [node.props?.children].flat()) {
      const found = find(child, type);
      if (found) return found;
    }
  }

  render();
  let cleanup = effect();
  t.after(() => cleanup?.());
  return {
    window,
    fetch,
    replacements,
    navigations,
    get: (type) => find(render(), type),
    replayEffect() {
      cleanup?.();
      cleanup = effect();
    },
    openFragment(fragment) {
      window.location.hash = fragment;
      window.dispatchEvent(new globalThis.Event('hashchange'));
    },
  };
}

test('un lien ouvert par navigation de fragment sur la page déjà chargée est lu', (t) => {
  const flow = setup(t);
  assert.match(flow.get('feedback').children, /Lien invalide/);
  flow.openFragment(valid);
  assert.equal(flow.get('button')?.children, 'Confirmer');
  assert.deepEqual(flow.replacements, [page]);
  assert.equal(flow.fetch.mock.callCount(), 0);
});

test('un lien initial reste disponible après le rejeu Strict Mode et exige un clic', async (t) => {
  const flow = setup(t, valid);
  flow.replayEffect();
  assert.equal(flow.window.location.href, page);
  assert.deepEqual(flow.replacements, [page]);
  assert.equal(flow.fetch.mock.callCount(), 0);
  flow.get('button').onClick();
  await setImmediate();
  assert.equal(flow.fetch.mock.callCount(), 1);
  const [url, request] = flow.fetch.mock.calls[0].arguments;
  assert.equal(
    url,
    apiOrigin + '/v1/consumer/programs/' + program + '/confirm',
  );
  assert.equal(request.method, 'POST');
  assert.deepEqual(JSON.parse(request.body), { token });
  assert.deepEqual(flow.navigations, ['/fidelite/compte']);
});

test('les fragments invalides sont retirés sans permettre la confirmation', (t) => {
  const flow = setup(t, '#token=court');
  for (const hash of [
    '#programme=' + program,
    '#token=' + token + '&programme=invalide',
  ]) {
    assert.equal(flow.window.location.href, page);
    assert.match(flow.get('feedback').children, /Lien invalide/);
    assert.equal(flow.get('button'), undefined);
    flow.openFragment(hash);
  }
  assert.equal(flow.window.location.href, page);
  assert.match(flow.get('feedback').children, /Lien invalide/);
  assert.equal(flow.get('button'), undefined);
  assert.equal(flow.fetch.mock.callCount(), 0);
});

test('un lien de récupération sans programme utilise le POST dédié', async (t) => {
  const flow = setup(t, '#token=' + token);
  assert.equal(flow.window.location.href, page);
  assert.equal(flow.fetch.mock.callCount(), 0);
  flow.get('button').onClick();
  await setImmediate();
  assert.equal(flow.fetch.mock.callCount(), 1);
  const [url, request] = flow.fetch.mock.calls[0].arguments;
  assert.equal(url, apiOrigin + '/v1/consumer/recover/confirm');
  assert.equal(request.method, 'POST');
  assert.deepEqual(JSON.parse(request.body), { token });
});
