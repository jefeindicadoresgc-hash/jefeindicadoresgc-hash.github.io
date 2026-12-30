'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

const VOID_TAGS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link',
    'meta', 'param', 'source', 'track', 'wbr', 'path', 'circle', 'rect',
    'line', 'polyline', 'polygon', 'ellipse', 'stop'
]);

function decodeEntities(str) {
    return String(str || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, ' ');
}

function escapeHtmlAttr(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function camelToKebab(s) {
    return String(s).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
}

function kebabToCamel(s) {
    return String(s).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

function cloneVal(v) {
    if (v === undefined || v === null || typeof v !== 'object') return v;
    return JSON.parse(JSON.stringify(v));
}

// ============================================================================
// LIGHTWEIGHT CSS SELECTOR MATCHER
// ============================================================================
function parseCompoundSelector(part) {
    let rest = part.trim();
    const negations = [];
    rest = rest.replace(/:not\(([^)]+)\)/g, (_, inner) => {
        negations.push(parseCompoundSelector(inner));
        return '';
    });

    // Strip pseudo-classes like :first-child etc. gracefully
    rest = rest.replace(/:[a-zA-Z-]+(\([^)]*\))?/g, '');

    let tag = null;
    const tagMatch = rest.match(/^([a-zA-Z*][a-zA-Z0-9_-]*)/);
    if (tagMatch) {
        tag = tagMatch[1] === '*' ? null : tagMatch[1].toUpperCase();
        rest = rest.slice(tagMatch[0].length);
    }

    const attrs = [];
    rest = rest.replace(/\[([^\]=]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g, (_, k, v1, v2, v3) => {
        attrs.push({
            key: k.trim().toLowerCase(),
            val: v1 ?? v2 ?? v3 ?? null
        });
        return '';
    });

    let id = null;
    const idMatch = rest.match(/#([a-zA-Z0-9_-]+)/);
    if (idMatch) {
        id = idMatch[1];
        rest = rest.replace(/#[a-zA-Z0-9_-]+/, '');
    }

    const classes = [];
    rest.replace(/\.([a-zA-Z0-9_-]+)/g, (_, cls) => {
        classes.push(cls);
    });

    return { tag, id, classes, attrs, negations };
}

function matchesCompound(el, parsed) {
    if (!el || el.nodeType !== 1) return false;
    if (parsed.tag && el.tagName !== parsed.tag) return false;
    if (parsed.id && el.id !== parsed.id) return false;
    for (const cls of parsed.classes) {
        if (!el.classList.contains(cls)) return false;
    }
    for (const a of parsed.attrs) {
        if (!el.hasAttribute(a.key)) return false;
        if (a.val !== null && String(el.getAttribute(a.key)) !== String(a.val)) return false;
    }
    for (const neg of parsed.negations) {
        if (matchesCompound(el, neg)) return false;
    }
    return true;
}

function matchesComplexSelector(el, selector) {
    // Tokenize combinators (' ' and '>') outside brackets
    const tokens = [];
    let buf = '';
    let bracketDepth = 0;
    let quote = null;
    for (let i = 0; i < selector.length; i++) {
        const ch = selector[i];
        if (quote) {
            buf += ch;
            if (ch === quote) quote = null;
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            buf += ch;
            continue;
        }
        if (ch === '[' || ch === '(') bracketDepth++;
        else if (ch === ']' || ch === ')') bracketDepth = Math.max(0, bracketDepth - 1);

        if (bracketDepth === 0 && (ch === '>' || /\s/.test(ch))) {
            if (buf.trim()) {
                tokens.push({ type: 'sel', val: parseCompoundSelector(buf.trim()) });
                buf = '';
            }
            if (ch === '>') {
                if (tokens.length && tokens[tokens.length - 1].type === 'desc') {
                    tokens[tokens.length - 1].type = 'child';
                } else {
                    tokens.push({ type: 'child' });
                }
            } else if (tokens.length && tokens[tokens.length - 1].type === 'sel') {
                tokens.push({ type: 'desc' });
            }
        } else {
            buf += ch;
        }
    }
    if (buf.trim()) tokens.push({ type: 'sel', val: parseCompoundSelector(buf.trim()) });
    if (!tokens.length) return false;
    if (tokens[tokens.length - 1].type !== 'sel') return false;

    function matchAt(node, idx) {
        if (!node || node.nodeType !== 1) return false;
        if (!matchesCompound(node, tokens[idx].val)) return false;
        if (idx === 0) return true;
        const comb = tokens[idx - 1].type;
        if (comb === 'child') {
            return matchAt(node.parentNode, idx - 2);
        }
        let p = node.parentNode;
        while (p && p.nodeType === 1) {
            if (matchAt(p, idx - 2)) return true;
            p = p.parentNode;
        }
        return false;
    }

    return matchAt(el, tokens.length - 1);
}

function splitSelectors(selectorList) {
    const out = [];
    let buf = '';
    let depth = 0;
    let quote = null;
    for (let i = 0; i < selectorList.length; i++) {
        const ch = selectorList[i];
        if (quote) {
            buf += ch;
            if (ch === quote) quote = null;
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            buf += ch;
            continue;
        }
        if (ch === '[' || ch === '(') depth++;
        else if (ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
        if (depth === 0 && ch === ',') {
            if (buf.trim()) out.push(buf.trim());
            buf = '';
        } else {
            buf += ch;
        }
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
}

// ============================================================================
// MOCK DOM IMPLEMENTATION
// ============================================================================
class MockTextNode {
    constructor(text, ownerDocument) {
        this.nodeType = 3;
        this.nodeValue = String(text ?? '');
        this.parentNode = null;
        this.ownerDocument = ownerDocument;
    }
    get textContent() { return this.nodeValue; }
    set textContent(v) { this.nodeValue = String(v ?? ''); }
}

class MockEvent {
    constructor(type, opts = {}) {
        this.type = type;
        this.bubbles = opts.bubbles !== false;
        this.cancelable = opts.cancelable !== false;
        this.defaultPrevented = false;
        this.propagationStopped = false;
        this.target = null;
        this.currentTarget = null;
        this.key = opts.key || '';
        this.touches = opts.touches || [];
    }
    preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
    stopPropagation() { this.propagationStopped = true; }
}

class MockElement {
    constructor(tagName, ownerDocument) {
        this.nodeType = 1;
        this.tagName = String(tagName).toUpperCase();
        this.ownerDocument = ownerDocument;
        this.parentNode = null;
        this.childNodes = [];
        this._attrs = new Map();
        this._listeners = new Map();
        this._explicitValue = undefined;
        this._checked = false;
        this._disabled = false;
        this._scrollTop = 0;

        this.style = new Proxy({}, {
            get: (target, prop) => {
                if (prop === 'setProperty') return (k, v) => { target[k] = v; };
                if (prop === 'removeProperty') return (k) => { delete target[k]; };
                return target[prop] ?? '';
            },
            set: (target, prop, val) => {
                target[prop] = val;
                return true;
            }
        });

        this.dataset = new Proxy({}, {
            get: (_, prop) => {
                const attrName = 'data-' + camelToKebab(prop);
                return this._attrs.has(attrName) ? this._attrs.get(attrName) : undefined;
            },
            set: (_, prop, val) => {
                const attrName = 'data-' + camelToKebab(prop);
                this._attrs.set(attrName, String(val));
                return true;
            },
            deleteProperty: (_, prop) => {
                const attrName = 'data-' + camelToKebab(prop);
                return this._attrs.delete(attrName);
            },
            has: (_, prop) => this._attrs.has('data-' + camelToKebab(prop)),
            ownKeys: () => {
                const keys = [];
                for (const k of this._attrs.keys()) {
                    if (k.startsWith('data-')) keys.push(kebabToCamel(k.slice(5)));
                }
                return keys;
            },
            getOwnPropertyDescriptor: (_, prop) => {
                const attrName = 'data-' + camelToKebab(prop);
                if (!this._attrs.has(attrName)) return undefined;
                return { enumerable: true, configurable: true, value: this._attrs.get(attrName) };
            }
        });

        this.classList = {
            add: (...cls) => {
                const set = new Set(this.className.split(/\s+/).filter(Boolean));
                cls.forEach((c) => { if (c) set.add(c); });
                this.className = Array.from(set).join(' ');
            },
            remove: (...cls) => {
                const rem = new Set(cls);
                const next = this.className.split(/\s+/).filter(c => c && !rem.has(c));
                this.className = next.join(' ');
            },
            toggle: (cls, force) => {
                const has = this.classList.contains(cls);
                const shouldAdd = force === undefined ? !has : Boolean(force);
                if (shouldAdd) this.classList.add(cls);
                else this.classList.remove(cls);
                return shouldAdd;
            },
            contains: (cls) => this.className.split(/\s+/).includes(cls)
        };
    }

    get children() {
        return this.childNodes.filter(n => n.nodeType === 1);
    }
    get firstChild() {
        return this.childNodes[0] || null;
    }
    get nextSibling() {
        if (!this.parentNode) return null;
        const idx = this.parentNode.childNodes.indexOf(this);
        return idx >= 0 && idx + 1 < this.parentNode.childNodes.length ? this.parentNode.childNodes[idx + 1] : null;
    }

    get id() { return this._attrs.get('id') || ''; }
    set id(v) { this._attrs.set('id', String(v ?? '')); }

    get className() { return this._attrs.get('class') || ''; }
    set className(v) { this._attrs.set('class', String(v ?? '')); }

    get disabled() { return this._disabled || this._attrs.has('disabled'); }
    set disabled(v) {
        this._disabled = Boolean(v);
        if (this._disabled) this._attrs.set('disabled', '');
        else this._attrs.delete('disabled');
    }

    get checked() { return this._checked || this._attrs.has('checked'); }
    set checked(v) {
        this._checked = Boolean(v);
        if (this._checked) this._attrs.set('checked', '');
        else this._attrs.delete('checked');
    }

    get value() {
        if (this._explicitValue !== undefined) return this._explicitValue;
        if (this.tagName === 'TEXTAREA') return this.textContent;
        if (this.tagName === 'SELECT') {
            const opts = this.querySelectorAll('option');
            const sel = opts.find(o => o.hasAttribute('selected')) || opts[0];
            return sel ? sel.value : '';
        }
        if (this.tagName === 'OPTION') {
            return this._attrs.has('value') ? this._attrs.get('value') : this.textContent;
        }
        return this._attrs.get('value') ?? '';
    }
    set value(v) {
        const s = String(v ?? '');
        this._explicitValue = s;
        if (this.tagName === 'TEXTAREA') {
            this.childNodes = s ? [new MockTextNode(s, this.ownerDocument)] : [];
        } else {
            this._attrs.set('value', s);
        }
    }

    get scrollHeight() { return 500; }
    get scrollTop() { return this._scrollTop; }
    set scrollTop(v) { this._scrollTop = v; }

    setAttribute(name, val) {
        const k = String(name).toLowerCase();
        const s = String(val ?? '');
        this._attrs.set(k, s);
        if (k === 'disabled') this._disabled = true;
        if (k === 'checked') this._checked = true;
        if (k === 'value') this._explicitValue = s;
    }
    getAttribute(name) {
        const k = String(name).toLowerCase();
        return this._attrs.has(k) ? this._attrs.get(k) : null;
    }
    hasAttribute(name) {
        return this._attrs.has(String(name).toLowerCase());
    }
    removeAttribute(name) {
        const k = String(name).toLowerCase();
        this._attrs.delete(k);
        if (k === 'disabled') this._disabled = false;
        if (k === 'checked') this._checked = false;
    }

    appendChild(node) {
        if (!node) return node;
        if (node.parentNode) node.parentNode.removeChild(node);
        node.parentNode = this;
        this.childNodes.push(node);
        return node;
    }
    insertBefore(newNode, refNode) {
        if (!refNode) return this.appendChild(newNode);
        if (newNode.parentNode) newNode.parentNode.removeChild(newNode);
        const idx = this.childNodes.indexOf(refNode);
        if (idx === -1) return this.appendChild(newNode);
        newNode.parentNode = this;
        this.childNodes.splice(idx, 0, newNode);
        return newNode;
    }
    removeChild(node) {
        const idx = this.childNodes.indexOf(node);
        if (idx >= 0) {
            this.childNodes.splice(idx, 1);
            node.parentNode = null;
        }
        return node;
    }
    remove() {
        if (this.parentNode) this.parentNode.removeChild(this);
    }

    get textContent() {
        return this.childNodes.map(c => c.textContent).join('');
    }
    set textContent(v) {
        const s = String(v ?? '');
        this.childNodes = s ? [new MockTextNode(s, this.ownerDocument)] : [];
        if (this.tagName === 'TEXTAREA') this._explicitValue = s;
    }
    get innerText() { return this.textContent; }
    set innerText(v) { this.textContent = v; }

    get innerHTML() {
        return this.childNodes.map(c => {
            if (c.nodeType === 3) return c.nodeValue;
            const tag = c.tagName.toLowerCase();
            const attrPairs = [];
            for (const [k, v] of c._attrs.entries()) {
                attrPairs.push(v === '' && (k === 'disabled' || k === 'checked' || k === 'selected') ? k : `${k}="${escapeHtmlAttr(v)}"`);
            }
            const attrStr = attrPairs.length ? ' ' + attrPairs.join(' ') : '';
            if (VOID_TAGS.has(tag)) return `<${tag}${attrStr}>`;
            return `<${tag}${attrStr}>${c.innerHTML}</${tag}>`;
        }).join('');
    }
    set innerHTML(html) {
        this.childNodes = [];
        if (this.tagName === 'SELECT') this._explicitValue = undefined;
        parseHtmlFragmentInto(String(html ?? ''), this, this.ownerDocument);
        if (this.tagName === 'TEXTAREA') this._explicitValue = this.textContent;
    }

    insertAdjacentHTML(position, html) {
        const tmp = new MockElement('div', this.ownerDocument);
        parseHtmlFragmentInto(String(html ?? ''), tmp, this.ownerDocument);
        const nodes = [...tmp.childNodes];
        const pos = String(position).toLowerCase();
        if (pos === 'beforeend') {
            nodes.forEach(n => this.appendChild(n));
        } else if (pos === 'afterbegin') {
            const first = this.firstChild;
            nodes.forEach(n => this.insertBefore(n, first));
        } else if (pos === 'beforebegin' && this.parentNode) {
            nodes.forEach(n => this.parentNode.insertBefore(n, this));
        } else if (pos === 'afterend' && this.parentNode) {
            const next = this.nextSibling;
            nodes.forEach(n => this.parentNode.insertBefore(n, next));
        }
    }

    matches(selector) {
        const sels = splitSelectors(selector);
        return sels.some(s => matchesComplexSelector(this, s));
    }

    closest(selector) {
        const sels = splitSelectors(selector);
        let cur = this;
        while (cur && cur.nodeType === 1) {
            if (sels.some(s => matchesComplexSelector(cur, s))) return cur;
            cur = cur.parentNode;
        }
        return null;
    }

    querySelectorAll(selector) {
        const sels = splitSelectors(selector);
        const results = [];
        const walk = (node) => {
            for (const child of node.childNodes) {
                if (child.nodeType === 1) {
                    if (sels.some(s => matchesComplexSelector(child, s))) results.push(child);
                    walk(child);
                }
            }
        };
        walk(this);
        return results;
    }

    querySelector(selector) {
        const sels = splitSelectors(selector);
        let found = null;
        const walk = (node) => {
            for (const child of node.childNodes) {
                if (found) return;
                if (child.nodeType === 1) {
                    if (sels.some(s => matchesComplexSelector(child, s))) {
                        found = child;
                        return;
                    }
                    walk(child);
                }
            }
        };
        walk(this);
        return found;
    }

    getElementsByTagName(tag) {
        const up = String(tag).toUpperCase();
        return this.querySelectorAll(up === '*' ? '*' : up.toLowerCase());
    }

    getBoundingClientRect() {
        return { top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40 };
    }

    addEventListener(type, fn) {
        if (!fn) return;
        if (!this._listeners.has(type)) this._listeners.set(type, []);
        this._listeners.get(type).push(fn);
    }

    removeEventListener(type, fn) {
        const arr = this._listeners.get(type);
        if (!arr) return;
        this._listeners.set(type, arr.filter(f => f !== fn));
    }

    dispatchEvent(evt) {
        if (!(evt instanceof MockEvent)) {
            evt = new MockEvent(evt?.type || 'event', evt);
        }
        if (!evt.target) evt.target = this;
        let cur = this;
        while (cur) {
            evt.currentTarget = cur;
            const list = cur._listeners?.get(evt.type) || [];
            for (const fn of [...list]) {
                fn.call(cur, evt);
            }
            if (!evt.bubbles || evt.propagationStopped) break;
            cur = cur.parentNode || (cur === this.ownerDocument ? this.ownerDocument._window : null);
        }
        return !evt.defaultPrevented;
    }

    click() {
        if (this.disabled) return;
        if (this.tagName === 'INPUT' && (this.getAttribute('type') === 'checkbox' || this.getAttribute('type') === 'radio')) {
            this.checked = !this.checked;
            this.dispatchEvent(new MockEvent('change'));
        }
        const ok = this.dispatchEvent(new MockEvent('click'));
        if (ok && (this.tagName === 'BUTTON' || this.tagName === 'INPUT')) {
            const tp = (this.getAttribute('type') || (this.tagName === 'BUTTON' ? 'submit' : '')).toLowerCase();
            if (tp === 'submit') {
                const form = this.closest('form');
                if (form) form.dispatchEvent(new MockEvent('submit'));
            }
        }
    }

    focus() {
        if (this.ownerDocument) this.ownerDocument.activeElement = this;
        this.dispatchEvent(new MockEvent('focus', { bubbles: false }));
    }

    blur() {
        if (this.ownerDocument && this.ownerDocument.activeElement === this) {
            this.ownerDocument.activeElement = this.ownerDocument.body;
        }
        this.dispatchEvent(new MockEvent('blur', { bubbles: false }));
    }
}

function parseAttributes(attrStr) {
    const attrs = [];
    const re = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let m;
    while ((m = re.exec(attrStr)) !== null) {
        const key = m[1].toLowerCase();
        const val = m[2] ?? m[3] ?? m[4] ?? '';
        attrs.push([key, decodeEntities(val)]);
    }
    return attrs;
}

function parseHtmlFragmentInto(html, rootEl, ownerDocument) {
    const stack = [rootEl];
    let i = 0;
    const len = html.length;

    while (i < len) {
        const lt = html.indexOf('<', i);
        if (lt === -1) {
            const txt = decodeEntities(html.slice(i));
            if (txt) stack[stack.length - 1].appendChild(new MockTextNode(txt, ownerDocument));
            break;
        }
        if (lt > i) {
            const txt = decodeEntities(html.slice(i, lt));
            if (txt) stack[stack.length - 1].appendChild(new MockTextNode(txt, ownerDocument));
        }
        if (html.startsWith('<!--', lt)) {
            const endC = html.indexOf('-->', lt + 4);
            i = endC === -1 ? len : endC + 3;
            continue;
        }
        if (html.startsWith('<!', lt)) {
            const endD = html.indexOf('>', lt + 2);
            i = endD === -1 ? len : endD + 1;
            continue;
        }
        // Find closing '>' respecting quotes
        let gt = -1;
        let q = null;
        for (let j = lt + 1; j < len; j++) {
            const ch = html[j];
            if (q) {
                if (ch === q) q = null;
            } else if (ch === '"' || ch === "'") {
                q = ch;
            } else if (ch === '>') {
                gt = j;
                break;
            }
        }
        if (gt === -1) break;
        const rawTag = html.slice(lt + 1, gt).trim();
        i = gt + 1;

        if (!rawTag) continue;
        if (rawTag.startsWith('/')) {
            const closeName = rawTag.slice(1).trim().toUpperCase();
            for (let s = stack.length - 1; s >= 1; s--) {
                if (stack[s].tagName === closeName) {
                    stack.length = s;
                    break;
                }
            }
            continue;
        }

        const selfClosing = rawTag.endsWith('/');
        const cleanTag = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
        const spaceIdx = cleanTag.search(/\s/);
        const tagName = (spaceIdx === -1 ? cleanTag : cleanTag.slice(0, spaceIdx)).toLowerCase();
        const attrPart = spaceIdx === -1 ? '' : cleanTag.slice(spaceIdx + 1);

        if (tagName === 'script' || tagName === 'style') {
            const closeTag = `</${tagName}>`;
            const endTag = html.toLowerCase().indexOf(closeTag, i);
            i = endTag === -1 ? len : endTag + closeTag.length;
            continue;
        }

        const el = new MockElement(tagName, ownerDocument);
        for (const [k, v] of parseAttributes(attrPart)) {
            el.setAttribute(k, v);
        }
        stack[stack.length - 1].appendChild(el);

        if (!selfClosing && !VOID_TAGS.has(tagName)) {
            stack.push(el);
        }
    }
}

class MockDocument {
    constructor() {
        this.nodeType = 9;
        this.visibilityState = 'visible';
        this.documentElement = new MockElement('html', this);
        this.head = new MockElement('head', this);
        this.body = new MockElement('body', this);
        this.documentElement.appendChild(this.head);
        this.documentElement.appendChild(this.body);
        this.activeElement = this.body;
        this._listeners = new Map();
        this._window = null;
    }

    createElement(tag) {
        return new MockElement(tag, this);
    }

    getElementById(id) {
        if (!id) return null;
        const target = String(id);
        let found = null;
        const walk = (node) => {
            for (const c of node.childNodes) {
                if (found) return;
                if (c.nodeType === 1) {
                    if (c.id === target) { found = c; return; }
                    walk(c);
                }
            }
        };
        walk(this.documentElement);
        return found;
    }

    querySelector(sel) {
        return this.documentElement.querySelector(sel);
    }

    querySelectorAll(sel) {
        return this.documentElement.querySelectorAll(sel);
    }

    addEventListener(type, fn) {
        if (!fn) return;
        if (!this._listeners.has(type)) this._listeners.set(type, []);
        this._listeners.get(type).push(fn);
    }

    removeEventListener(type, fn) {
        const arr = this._listeners.get(type);
        if (!arr) return;
        this._listeners.set(type, arr.filter(f => f !== fn));
    }

    dispatchEvent(evt) {
        if (!(evt instanceof MockEvent)) evt = new MockEvent(evt?.type || 'event', evt);
        if (!evt.target) evt.target = this;
        evt.currentTarget = this;
        const list = this._listeners.get(evt.type) || [];
        for (const fn of [...list]) fn.call(this, evt);
        if (evt.bubbles && !evt.propagationStopped && this._window) {
            this._window.dispatchEvent(evt);
        }
        return !evt.defaultPrevented;
    }
}

function loadHtmlIntoDocument(relHtmlPath, doc) {
    const absPath = path.isAbsolute(relHtmlPath) ? relHtmlPath : path.join(REPO_ROOT, relHtmlPath);
    const html = fs.readFileSync(absPath, 'utf8');
    const bodyMatch = html.match(/<body([^>]*)>([\s\S]*)<\/body>/i);
    if (bodyMatch) {
        doc.body.childNodes = [];
        for (const [k, v] of parseAttributes(bodyMatch[1])) {
            doc.body.setAttribute(k, v);
        }
        parseHtmlFragmentInto(bodyMatch[2], doc.body, doc);
    } else {
        parseHtmlFragmentInto(html, doc.body, doc);
    }
}

// ============================================================================
// IN-MEMORY FIREBASE RTDB & FIRESTORE MOCK
// ============================================================================
function splitPath(p) {
    return String(p || '').split('/').filter(Boolean);
}

function joinPath(base, sub) {
    const a = splitPath(base);
    const b = splitPath(sub);
    return [...a, ...b].join('/');
}

function getAtPath(root, pathStr) {
    const parts = splitPath(pathStr);
    let cur = root;
    for (const part of parts) {
        if (cur === null || cur === undefined || typeof cur !== 'object') return null;
        cur = cur[part];
    }
    return cur === undefined ? null : cloneVal(cur);
}

function setAtPath(root, pathStr, val) {
    const parts = splitPath(pathStr);
    if (!parts.length) {
        for (const k of Object.keys(root)) delete root[k];
        if (val && typeof val === 'object') Object.assign(root, cloneVal(val));
        return;
    }
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
        const p = parts[i];
        if (!cur[p] || typeof cur[p] !== 'object') cur[p] = {};
        cur = cur[p];
    }
    const last = parts[parts.length - 1];
    if (val === null || val === undefined) {
        delete cur[last];
    } else {
        cur[last] = cloneVal(val);
    }
}

function createRtdbInstance(dbKey, allWrites) {
    const data = {};
    const listeners = [];
    let pushCounter = 0;

    function notifyForPaths(changedPaths) {
        const normalizedChanged = changedPaths.map(p => splitPath(p).join('/'));
        for (const l of [...listeners]) {
            const lp = splitPath(l.path).join('/');
            const hit = normalizedChanged.some(cp =>
                lp === '' || cp === '' || cp === lp || cp.startsWith(lp + '/') || lp.startsWith(cp + '/')
            );
            if (hit) {
                emitToListener(l);
            }
        }
    }

    function getNestedOrderVal(obj, childPath) {
        if (!childPath || obj === null || obj === undefined || typeof obj !== 'object') return null;
        const parts = splitPath(childPath);
        let cur = obj;
        for (const p of parts) {
            if (cur === null || cur === undefined || typeof cur !== 'object') return null;
            cur = cur[p];
        }
        return cur === undefined ? null : cur;
    }

    function compareRtdbValues(aVal, bVal, aKey, bKey) {
        const rank = (v) => {
            if (v === null || v === undefined) return 0;
            if (typeof v === 'boolean') return 1;
            if (typeof v === 'number') return 2;
            if (typeof v === 'string') return 3;
            return 4;
        };
        const ra = rank(aVal);
        const rb = rank(bVal);
        if (ra !== rb) return ra - rb;
        if (ra === 0) return aKey.localeCompare(bKey);
        if (ra === 1) return (aVal === bVal) ? aKey.localeCompare(bKey) : (aVal ? 1 : -1);
        if (ra === 2) return (aVal !== bVal) ? (aVal - bVal) : aKey.localeCompare(bKey);
        if (ra === 3) return (aVal !== bVal) ? (aVal < bVal ? -1 : 1) : aKey.localeCompare(bKey);
        return aKey.localeCompare(bKey);
    }

    function compareKeyStrings(a, b) {
        return a === b ? 0 : (a < b ? -1 : 1);
    }

    function applyQuery(val, qOpts = {}) {
        const {
            limitLast = null,
            limitFirst = null,
            orderByChildPath = null,
            orderByKeyFlag = false,
            startAtVal = undefined,
            endAtVal = undefined,
            equalToVal = undefined
        } = qOpts;
        const hasFilter = startAtVal !== undefined || endAtVal !== undefined || equalToVal !== undefined;
        if (!val || typeof val !== 'object' || Array.isArray(val)) return val;
        if (!orderByChildPath && !orderByKeyFlag && !hasFilter && (!limitLast || Object.keys(val).length <= limitLast) && (!limitFirst || Object.keys(val).length <= limitFirst)) {
            return val;
        }
        let entries = Object.entries(val);
        const getSortVal = (k, v) => (orderByChildPath ? getNestedOrderVal(v, orderByChildPath) : k);

        if (orderByChildPath) {
            entries.sort(([ka, va], [kb, vb]) =>
                compareRtdbValues(
                    getNestedOrderVal(va, orderByChildPath),
                    getNestedOrderVal(vb, orderByChildPath),
                    ka,
                    kb
                )
            );
        } else if (orderByKeyFlag) {
            entries.sort(([ka], [kb]) => compareKeyStrings(ka, kb));
        }

        if (equalToVal !== undefined) {
            entries = entries.filter(([k, v]) => {
                const sv = getSortVal(k, v);
                if (orderByChildPath) return sv === equalToVal;
                return String(sv) === String(equalToVal);
            });
        }
        if (startAtVal !== undefined) {
            entries = entries.filter(([k, v]) => {
                const sv = getSortVal(k, v);
                if (orderByChildPath) return compareRtdbValues(sv, startAtVal, k, k) >= 0;
                return String(sv) >= String(startAtVal);
            });
        }
        if (endAtVal !== undefined) {
            entries = entries.filter(([k, v]) => {
                const sv = getSortVal(k, v);
                if (orderByChildPath) return compareRtdbValues(sv, endAtVal, k, k) <= 0;
                return String(sv) <= String(endAtVal);
            });
        }

        if (limitFirst && entries.length > limitFirst) {
            entries = entries.slice(0, limitFirst);
        }
        if (limitLast && entries.length > limitLast) {
            entries = entries.slice(-limitLast);
        }
        const out = {};
        for (const [k, v] of entries) out[k] = v;
        return out;
    }

    function makeSnap(pathStr, qOpts = {}) {
        let v = getAtPath(data, pathStr);
        if (v && typeof v === 'object') {
            v = applyQuery(v, qOpts);
        }
        return {
            key: splitPath(pathStr).pop() || null,
            val: () => cloneVal(v),
            exists: () => v !== null && v !== undefined
        };
    }

    function emitToListener(l) {
        try {
            l.cb(makeSnap(l.path, l.qOpts));
        } catch (err) {
            if (l.errCb) l.errCb(err);
            else throw err;
        }
    }

    function makeRef(refPath = '', qOpts = {}) {
        const safeOpts = qOpts && typeof qOpts === 'object' ? qOpts : {};
        const normPath = splitPath(refPath).join('/');
        const opts = {
            limitLast: safeOpts.limitLast ?? null,
            limitFirst: safeOpts.limitFirst ?? null,
            orderByChildPath: safeOpts.orderByChildPath ?? null,
            orderByKeyFlag: Boolean(safeOpts.orderByKeyFlag),
            startAtVal: safeOpts.startAtVal,
            endAtVal: safeOpts.endAtVal,
            equalToVal: safeOpts.equalToVal
        };
        const refObj = {
            _isMockRef: true,
            _dbKey: dbKey,
            key: splitPath(normPath).pop() || null,
            path: normPath,
            limitLast: opts.limitLast,
            orderByChildPath: opts.orderByChildPath,
            child: (sub) => makeRef(joinPath(normPath, sub)),
            orderByChild: (childPath) => makeRef(normPath, { ...opts, orderByChildPath: childPath, orderByKeyFlag: false }),
            orderByKey: () => makeRef(normPath, { ...opts, orderByKeyFlag: true, orderByChildPath: null }),
            startAt: (val) => makeRef(normPath, { ...opts, startAtVal: val }),
            endAt: (val) => makeRef(normPath, { ...opts, endAtVal: val }),
            equalTo: (val) => makeRef(normPath, { ...opts, equalToVal: val }),
            limitToLast: (n) => makeRef(normPath, { ...opts, limitLast: n }),
            limitToFirst: (n) => makeRef(normPath, { ...opts, limitFirst: n }),
            onDisconnect: () => ({
                update: () => Promise.resolve(),
                set: () => Promise.resolve(),
                remove: () => Promise.resolve()
            }),
            on: (evt, cb, errCb) => {
                if (evt !== 'value') return cb;
                const entry = { path: normPath, qOpts: opts, cb, errCb };
                listeners.push(entry);
                emitToListener(entry);
                return () => {
                    const idx = listeners.indexOf(entry);
                    if (idx >= 0) listeners.splice(idx, 1);
                };
            },
            off: (evt, cb) => {
                for (let i = listeners.length - 1; i >= 0; i--) {
                    if (listeners[i].path === normPath && (!cb || listeners[i].cb === cb)) {
                        listeners.splice(i, 1);
                    }
                }
            },
            once: () => Promise.resolve(makeSnap(normPath, opts)),
            set: (val) => {
                setAtPath(data, normPath, val);
                const rec = { dbKey, op: 'set', path: normPath, payload: cloneVal(val), ts: Date.now() };
                allWrites.push(rec);
                notifyForPaths([normPath]);
                return Promise.resolve();
            },
            update: (obj) => {
                const changed = [];
                if (obj && typeof obj === 'object') {
                    for (const [k, v] of Object.entries(obj)) {
                        const targetPath = joinPath(normPath, k);
                        setAtPath(data, targetPath, v);
                        changed.push(targetPath);
                    }
                }
                const rec = { dbKey, op: 'update', path: normPath, payload: cloneVal(obj), ts: Date.now() };
                allWrites.push(rec);
                notifyForPaths(changed);
                return Promise.resolve();
            },
            push: (val) => {
                pushCounter++;
                const newKey = `-MockKey${pushCounter}`;
                const childPath = joinPath(normPath, newKey);
                const childRef = makeRef(childPath);
                if (val !== undefined) {
                    setAtPath(data, childPath, val);
                    allWrites.push({ dbKey, op: 'push', path: childPath, payload: cloneVal(val), ts: Date.now() });
                    notifyForPaths([childPath]);
                    const p = Promise.resolve(childRef);
                    p.key = newKey;
                    p.ref = childRef;
                    return p;
                }
                return childRef;
            },
            remove: () => refObj.set(null)
        };
        return refObj;
    }

    return {
        dbKey,
        data,
        ref: (p = '') => makeRef(p),
        seed: (p, val) => {
            setAtPath(data, p, val);
            notifyForPaths([p]);
        },
        get: (p = '') => getAtPath(data, p)
    };
}

function createFirebaseMock() {
    const writes = [];
    const rtdbByUrl = new Map();
    const apps = [];
    const firestoreCols = new Map();
    const fsListeners = [];

    function getRtdbForConfig(config = {}, name = '[DEFAULT]') {
        const key = config.databaseURL || name || '[DEFAULT]';
        if (!rtdbByUrl.has(key)) rtdbByUrl.set(key, createRtdbInstance(key, writes));
        return rtdbByUrl.get(key);
    }

    function createFirestoreInstance() {
        const makeQuery = (colName) => ({
            orderBy: () => makeQuery(colName),
            limit: () => makeQuery(colName),
            where: () => makeQuery(colName),
            onSnapshot: (cb) => {
                const docsMap = firestoreCols.get(colName) || {};
                const makeFsSnap = (dm) => {
                    const docArr = Object.entries(dm).map(([id, datos]) => ({
                        id,
                        data: () => ({ datos: cloneVal(datos), ...(datos && typeof datos === 'object' ? cloneVal(datos) : {}) })
                    }));
                    return {
                        forEach: (fn) => docArr.forEach(fn),
                        docs: docArr
                    };
                };
                const entry = { colName, cb, makeFsSnap };
                fsListeners.push(entry);
                cb(makeFsSnap(docsMap));
                return () => {
                    const idx = fsListeners.indexOf(entry);
                    if (idx >= 0) fsListeners.splice(idx, 1);
                };
            },
            doc: (docId) => ({
                get: () => {
                    const dm = firestoreCols.get(colName) || {};
                    const d = dm[docId];
                    return Promise.resolve({
                        exists: d !== undefined,
                        data: () => (d ? { datos: cloneVal(d) } : undefined)
                    });
                },
                set: (val) => {
                    const dm = firestoreCols.get(colName) || {};
                    dm[docId] = cloneVal(val?.datos ?? val);
                    firestoreCols.set(colName, dm);
                    writes.push({ dbKey: 'firestore', op: 'set', path: `${colName}/${docId}`, payload: cloneVal(val), ts: Date.now() });
                    return Promise.resolve();
                }
            })
        });
        return {
            collection: (colName) => makeQuery(colName)
        };
    }

    const fsInstance = createFirestoreInstance();

    const firebase = {
        apps,
        initializeApp: (config = {}, name = '[DEFAULT]') => {
            const existing = apps.find(a => a.name === name);
            if (existing) return existing;
            const rtdbInst = getRtdbForConfig(config, name);
            const appObj = {
                name,
                options: config,
                database: () => rtdbInst,
                firestore: () => fsInstance
            };
            apps.push(appObj);
            return appObj;
        },
        app: (name = '[DEFAULT]') => {
            const found = apps.find(a => a.name === name);
            if (!found) throw new Error(`No Firebase App '${name}'`);
            return found;
        },
        database: (app) => (app && typeof app.database === 'function' ? app.database() : firebase.app().database()),
        firestore: (app) => (app && typeof app.firestore === 'function' ? app.firestore() : firebase.app().firestore())
    };

    function getModularRtdbApi(defaultDb) {
        return {
            initializeApp: (cfg, name) => firebase.initializeApp(cfg, name),
            getDatabase: (app) => (app && typeof app.database === 'function' ? app.database() : defaultDb),
            ref: (dbOrRef, sub = '') => {
                if (dbOrRef && dbOrRef._isMockRef) return dbOrRef.child(sub);
                const targetDb = dbOrRef || defaultDb;
                return targetDb.ref(sub);
            },
            onValue: (refOrQuery, cb, errCb) => refOrQuery.on('value', cb, errCb),
            get: (refOrQuery) => refOrQuery.once('value'),
            push: (refObj, val) => refObj.push(val),
            set: (refObj, val) => refObj.set(val),
            update: (refObj, obj) => refObj.update(obj),
            remove: (refObj) => refObj.remove(),
            serverTimestamp: () => Date.now(),
            query: (refObj, ...constraints) => {
                let cur = refObj;
                for (const fn of constraints) {
                    if (typeof fn === 'function') cur = fn(cur);
                }
                return cur;
            },
            orderByChild: (childPath) => (refObj) => refObj.orderByChild(childPath),
            orderByKey: () => (refObj) => refObj.orderByKey(),
            startAt: (val) => (refObj) => refObj.startAt(val),
            endAt: (val) => (refObj) => refObj.endAt(val),
            equalTo: (val) => (refObj) => refObj.equalTo(val),
            limitToLast: (n) => (refObj) => refObj.limitToLast(n),
            limitToFirst: (n) => (refObj) => refObj.limitToFirst(n),
            onDisconnect: (refObj) => refObj.onDisconnect()
        };
    }

    return {
        firebase,
        writes,
        resetWrites: () => { writes.length = 0; },
        getDb: (urlOrKey = 'https://tablero-pruebas-default-rtdb.firebaseio.com') => getRtdbForConfig({ databaseURL: urlOrKey }, urlOrKey),
        seedRtdb: (urlOrKey, pathStr, val) => getRtdbForConfig({ databaseURL: urlOrKey }, urlOrKey).seed(pathStr, val),
        getRtdb: (urlOrKey, pathStr) => getRtdbForConfig({ databaseURL: urlOrKey }, urlOrKey).get(pathStr),
        seedFirestore: (colName, docsMap) => {
            firestoreCols.set(colName, cloneVal(docsMap || {}));
            for (const l of fsListeners) {
                if (l.colName === colName) l.cb(l.makeFsSnap(firestoreCols.get(colName)));
            }
        },
        getModularRtdbApi,
        getFirestoreApi: () => ({
            getFirestore: () => fsInstance,
            collection: (db, col) => fsInstance.collection(col),
            onSnapshot: (colRef, cb) => colRef.onSnapshot(cb)
        })
    };
}

// ============================================================================
// MOCK SPEECH RECOGNITION & AUDIO CONTEXT
// ============================================================================
function createSpeechAndAudioMocks() {
    const audioEvents = [];
    const speechInstances = [];

    class MockAudioContext {
        constructor() {
            this.currentTime = 0;
            this.destination = {};
            audioEvents.push({ type: 'AudioContext', ts: Date.now() });
        }
        createOscillator() {
            const osc = {
                type: 'sine',
                frequency: { value: 440 },
                connect: () => {},
                start: (t) => audioEvents.push({ type: 'osc_start', t, freq: osc.frequency.value }),
                stop: () => {}
            };
            return osc;
        }
        createGain() {
            return {
                gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
                connect: () => {}
            };
        }
    }

    class MockSpeechRecognition {
        constructor() {
            this.lang = 'es-MX';
            this.continuous = false;
            this.interimResults = false;
            this.started = false;
            this.stopped = false;
            this.onresult = null;
            this.onerror = null;
            this.onend = null;
            speechInstances.push(this);
        }
        start() { this.started = true; }
        stop() { this.stopped = true; }
        emitResult(transcript) {
            if (this.onresult) {
                this.onresult({ results: [[{ transcript }]] });
            }
        }
    }

    return { audioEvents, speechInstances, MockAudioContext, MockSpeechRecognition };
}

// ============================================================================
// BROWSER ENVIRONMENT & VM MODULE LOADER
// ============================================================================
function createStorageMock() {
    const store = new Map();
    return {
        getItem: (k) => (store.has(String(k)) ? store.get(String(k)) : null),
        setItem: (k, v) => { store.set(String(k), String(v)); },
        removeItem: (k) => { store.delete(String(k)); },
        clear: () => { store.clear(); }
    };
}

function createBrowserEnv(options = {}) {
    const { htmlPath = null, urlSearch = '', firebaseMock = createFirebaseMock() } = options;
    const document = new MockDocument();
    if (htmlPath) loadHtmlIntoDocument(htmlPath, document);

    const { audioEvents, speechInstances, MockAudioContext, MockSpeechRecognition } = createSpeechAndAudioMocks();
    const localStorage = createStorageMock();
    const sessionStorage = createStorageMock();
    const timers = new Set();
    const intervals = new Set();
    const winListeners = new Map();

    const location = {
        protocol: 'https:',
        hostname: 'localhost',
        pathname: '/',
        search: urlSearch || '',
        href: 'https://localhost/' + (urlSearch || '')
    };

    const navigator = {
        userAgent: 'Mozilla/5.0 (NodeTest)',
        vibrate: () => true,
        standalone: false,
        serviceWorker: {
            register: () => Promise.resolve({ scope: '/' })
        }
    };

    const windowObj = {
        document,
        localStorage,
        sessionStorage,
        navigator,
        location,
        firebase: firebaseMock.firebase,
        AudioContext: MockAudioContext,
        webkitAudioContext: MockAudioContext,
        SpeechRecognition: MockSpeechRecognition,
        webkitSpeechRecognition: MockSpeechRecognition,
        scrollTo: () => {},
        confirm: () => true,
        alert: () => {},
        matchMedia: () => ({ matches: false }),
        fetch: () => Promise.reject(new Error('Network disabled in offline tests')),
        URL,
        URLSearchParams,
        Intl,
        Event: MockEvent,
        CustomEvent: MockEvent,
        addEventListener: (type, fn) => {
            if (!winListeners.has(type)) winListeners.set(type, []);
            winListeners.get(type).push(fn);
        },
        removeEventListener: (type, fn) => {
            const arr = winListeners.get(type);
            if (arr) winListeners.set(type, arr.filter(f => f !== fn));
        },
        dispatchEvent: (evt) => {
            const list = winListeners.get(evt?.type) || [];
            for (const fn of [...list]) fn.call(windowObj, evt);
            return true;
        },
        setTimeout: (fn, ms, ...args) => {
            const id = setTimeout(() => {
                timers.delete(id);
                fn(...args);
            }, ms);
            if (typeof id.unref === 'function') id.unref();
            timers.add(id);
            return id;
        },
        clearTimeout: (id) => {
            timers.delete(id);
            clearTimeout(id);
        },
        setInterval: (fn, ms, ...args) => {
            const id = setInterval(fn, ms, ...args);
            if (typeof id.unref === 'function') id.unref();
            intervals.add(id);
            return id;
        },
        clearInterval: (id) => {
            intervals.delete(id);
            clearInterval(id);
        },
        requestAnimationFrame: (cb) => windowObj.setTimeout(() => cb(Date.now()), 0),
        console,
        Date,
        Math,
        JSON,
        Number,
        String,
        Boolean,
        Array,
        Object,
        Set,
        Map,
        RegExp,
        Error,
        Promise,
        parseInt,
        parseFloat,
        isNaN,
        isFinite,
        encodeURIComponent,
        decodeURIComponent
    };

    windowObj.window = windowObj;
    windowObj.globalThis = windowObj;
    windowObj.self = windowObj;
    document._window = windowObj;

    const context = vm.createContext(windowObj);

    function cleanup() {
        for (const id of timers) clearTimeout(id);
        for (const id of intervals) clearInterval(id);
        timers.clear();
        intervals.clear();
    }

    return {
        window: windowObj,
        document,
        context,
        firebaseMock,
        localStorage,
        sessionStorage,
        audioEvents,
        speechInstances,
        fireDOMContentLoaded: () => {
            document.dispatchEvent(new MockEvent('DOMContentLoaded', { bubbles: false }));
        },
        cleanup
    };
}

function runScript(relPath, env) {
    const absPath = path.isAbsolute(relPath) ? relPath : path.join(REPO_ROOT, relPath);
    const code = fs.readFileSync(absPath, 'utf8');
    vm.runInContext(code, env.context, { filename: absPath });
}

function transformEsModuleToCjs(code, relPath) {
    let out = code;
    out = out.replace(/import\.meta\.url/g, JSON.stringify(`https://localhost/${relPath.replace(/\\/g, '/')}`));

    // Handle multiline/singleline `import { a, b as c } from "spec";`
    out = out.replace(
        /^\s*import\s*\{([\s\S]*?)\}\s*from\s*["']([^"']+)["']\s*;?/gm,
        (_, specs, modPath) => {
            const mapped = specs
                .split(',')
                .map(s => s.trim())
                .filter(Boolean)
                .map(s => {
                    const parts = s.split(/\s+as\s+/);
                    return parts.length === 2 ? `${parts[0].trim()}: ${parts[1].trim()}` : parts[0].trim();
                })
                .join(', ');
            return `const { ${mapped} } = __require(${JSON.stringify(modPath)});`;
        }
    );

    // Handle `import foo from "spec";`
    out = out.replace(
        /^\s*import\s+([a-zA-Z0-9_$]+)\s+from\s*["']([^"']+)["']\s*;?/gm,
        (_, name, modPath) => `const ${name} = __require(${JSON.stringify(modPath)}).default || __require(${JSON.stringify(modPath)});`
    );

    // Handle `import * as ns from "spec";`
    out = out.replace(
        /^\s*import\s+\*\s+as\s+([a-zA-Z0-9_$]+)\s+from\s*["']([^"']+)["']\s*;?/gm,
        (_, name, modPath) => `const ${name} = __require(${JSON.stringify(modPath)});`
    );

    const exportedNames = [];
    out = out.replace(/^\s*export\s+(async\s+)?function\s+([a-zA-Z0-9_$]+)/gm, (_, asyncKw, fnName) => {
        exportedNames.push(fnName);
        return `${asyncKw || ''}function ${fnName}`;
    });
    out = out.replace(/^\s*export\s+(const|let|var)\s+([a-zA-Z0-9_$]+)/gm, (_, kw, varName) => {
        exportedNames.push(varName);
        return `${kw} ${varName}`;
    });

    // Handle `export { a, b as c };` or `export { a } from "...";`
    out = out.replace(/^\s*export\s*\{([\s\S]*?)\}(?:\s*from\s*["']([^"']+)["'])?\s*;?/gm, (_, specs, fromMod) => {
        const items = specs.split(',').map(s => s.trim()).filter(Boolean);
        if (fromMod) {
            const lines = [`const __reexp = __require(${JSON.stringify(fromMod)});`];
            for (const item of items) {
                const parts = item.split(/\s+as\s+/);
                const src = parts[0].trim();
                const dst = (parts[1] || parts[0]).trim();
                lines.push(`__exports[${JSON.stringify(dst)}] = __reexp[${JSON.stringify(src)}];`);
            }
            return lines.join('\n');
        }
        return items.map(item => {
            const parts = item.split(/\s+as\s+/);
            const src = parts[0].trim();
            const dst = (parts[1] || parts[0]).trim();
            return `__exports[${JSON.stringify(dst)}] = ${src};`;
        }).join('\n');
    });

    for (const name of exportedNames) {
        out += `\n__exports[${JSON.stringify(name)}] = typeof ${name} !== 'undefined' ? ${name} : undefined;`;
    }
    return out;
}

function loadEsModule(relPath, env, options = {}) {
    const absPath = path.isAbsolute(relPath) ? relPath : path.join(REPO_ROOT, relPath);
    const normRel = path.relative(REPO_ROOT, absPath).replace(/\\/g, '/');
    const cache = options._cache || new Map();
    if (cache.has(absPath)) return cache.get(absPath);

    const { firebaseDb = env.firebaseMock.getDb(), extraStubs = {} } = options;
    const rtdbApi = env.firebaseMock.getModularRtdbApi(firebaseDb);
    const fsApi = env.firebaseMock.getFirestoreApi();

    const resolver = (spec) => {
        const cleanSpec = spec.split('?')[0];
        if (extraStubs[cleanSpec] || extraStubs[spec]) return extraStubs[cleanSpec] || extraStubs[spec];
        if (cleanSpec.includes('firebase-database.js')) return rtdbApi;
        if (cleanSpec.includes('firebase-app.js')) return { initializeApp: rtdbApi.initializeApp };
        if (cleanSpec.includes('firebase-firestore.js')) return fsApi;
        if (cleanSpec.endsWith('lepa-avatar.js')) {
            return {
                generarSvgTortugaMini: () => '<svg class="lepa-mini"></svg>',
                normalizarPaletaTortuga: (p) => p || 'azul'
            };
        }
        if (cleanSpec.startsWith('./') || cleanSpec.startsWith('../')) {
            const targetAbs = path.resolve(path.dirname(absPath), cleanSpec);
            if (extraStubs[targetAbs]) return extraStubs[targetAbs];
            return loadEsModule(targetAbs, env, { ...options, _cache: cache });
        }
        return {};
    };

    const rawCode = fs.readFileSync(absPath, 'utf8');
    const transformed = transformEsModuleToCjs(rawCode, normRel);
    const exportsObj = {};
    cache.set(absPath, exportsObj);

    const wrapperCode = `(function(__exports, __require) {\n${transformed}\n})`;
    const fn = vm.runInContext(wrapperCode, env.context, { filename: absPath });
    fn(exportsObj, resolver);
    return exportsObj;
}

module.exports = {
    REPO_ROOT,
    MockElement,
    MockEvent,
    MockDocument,
    loadHtmlIntoDocument,
    createFirebaseMock,
    createBrowserEnv,
    runScript,
    loadEsModule
};
