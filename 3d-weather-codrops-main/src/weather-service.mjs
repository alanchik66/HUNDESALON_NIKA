/**
 * Reconstructed maintained JavaScript from the deployed authored module.
 * Original JSX/build sources were unavailable; this is not upstream source.
 * Shader, CSS, locale strings, request behavior, and public contracts are retained.
 * Existing dependency runtimes remain explicitly vendored build inputs.
 */
import { n as e } from '../dist-widget/rolldown-runtime-CwX0HnDi.mjs';
import { hasCompleteForecast, WEATHER_REFRESH_INTERVAL_MS, isCurrentWeatherFresh, currentSatelliteFrames } from './weather-lifecycle.mjs?v=20261201-weather-live-v1';
function t(e, t) {
  return function () {
    return e.apply(t, arguments);
  };
}
var { toString: n } = Object.prototype,
  { getPrototypeOf: r } = Object,
  { iterator: i, toStringTag: a } = Symbol,
  o = (e => t => {
    let r = n.call(t);
    return e[r] || (e[r] = r.slice(8, -1).toLowerCase());
  })(Object.create(null)),
  s = e => ((e = e.toLowerCase()), t => o(t) === e),
  c = e => t => typeof t === e,
  { isArray: l } = Array,
  u = c(`undefined`);
function d(e) {
  return (
    e !== null &&
    !u(e) &&
    e.constructor !== null &&
    !u(e.constructor) &&
    h(e.constructor.isBuffer) &&
    e.constructor.isBuffer(e)
  );
}
var f = s(`ArrayBuffer`);
function p(e) {
  let t;
  return (
    (t = typeof ArrayBuffer < `u` && ArrayBuffer.isView ? ArrayBuffer.isView(e) : e && e.buffer && f(e.buffer)),
    t
  );
}
var m = c(`string`),
  h = c(`function`),
  g = c(`number`),
  _ = e => typeof e == `object` && !!e,
  v = e => e === !0 || e === !1,
  y = e => {
    if (o(e) !== `object`) return !1;
    let t = r(e);
    return (t === null || t === Object.prototype || Object.getPrototypeOf(t) === null) && !(a in e) && !(i in e);
  },
  ee = e => {
    if (!_(e) || d(e)) return !1;
    try {
      return Object.keys(e).length === 0 && Object.getPrototypeOf(e) === Object.prototype;
    } catch {
      return !1;
    }
  },
  b = s(`Date`),
  x = s(`File`),
  S = e => !!(e && e.uri !== void 0),
  C = e => e && e.getParts !== void 0,
  te = s(`Blob`),
  ne = s(`FileList`),
  re = e => _(e) && h(e.pipe);
function ie() {
  return typeof globalThis < `u`
    ? globalThis
    : typeof self < `u`
      ? self
      : typeof window < `u`
        ? window
        : typeof global < `u`
          ? global
          : {};
}
var ae = ie(),
  oe = ae.FormData === void 0 ? void 0 : ae.FormData,
  se = e => {
    if (!e) return !1;
    if (oe && e instanceof oe) return !0;
    let t = r(e);
    if (!t || t === Object.prototype || !h(e.append)) return !1;
    let n = o(e);
    return n === `formdata` || (n === `object` && h(e.toString) && e.toString() === `[object FormData]`);
  },
  ce = s(`URLSearchParams`),
  [le, ue, de, fe] = [`ReadableStream`, `Request`, `Response`, `Headers`].map(s),
  pe = e => (e.trim ? e.trim() : e.replace(/^[\s\uFEFF\xA0]+|[\s\uFEFF\xA0]+$/g, ``));
function w(e, t, { allOwnKeys: n = !1 } = {}) {
  if (e == null) return;
  let r, i;
  if ((typeof e != `object` && (e = [e]), l(e))) for (r = 0, i = e.length; r < i; r++) t.call(null, e[r], r, e);
  else {
    if (d(e)) return;
    let i = n ? Object.getOwnPropertyNames(e) : Object.keys(e),
      a = i.length,
      o;
    for (r = 0; r < a; r++) ((o = i[r]), t.call(null, e[o], o, e));
  }
}
function me(e, t) {
  if (d(e)) return null;
  t = t.toLowerCase();
  let n = Object.keys(e),
    r = n.length,
    i;
  for (; r-- > 0;) if (((i = n[r]), t === i.toLowerCase())) return i;
  return null;
}
var T = typeof globalThis < `u` ? globalThis : typeof self < `u` ? self : typeof window < `u` ? window : global,
  he = e => !u(e) && e !== T;
function ge() {
  let { caseless: e, skipUndefined: t } = (he(this) && this) || {},
    n = {},
    r = (r, i) => {
      if (i === `__proto__` || i === `constructor` || i === `prototype`) return;
      let a = (e && me(n, i)) || i;
      y(n[a]) && y(r)
        ? (n[a] = ge(n[a], r))
        : y(r)
          ? (n[a] = ge({}, r))
          : l(r)
            ? (n[a] = r.slice())
            : (!t || !u(r)) && (n[a] = r);
    };
  for (let e = 0, t = arguments.length; e < t; e++) arguments[e] && w(arguments[e], r);
  return n;
}
var _e = (e, n, r, { allOwnKeys: i } = {}) => (
    w(
      n,
      (n, i) => {
        r && h(n)
          ? Object.defineProperty(e, i, { value: t(n, r), writable: !0, enumerable: !0, configurable: !0 })
          : Object.defineProperty(e, i, { value: n, writable: !0, enumerable: !0, configurable: !0 });
      },
      { allOwnKeys: i }
    ),
    e
  ),
  ve = e => (e.charCodeAt(0) === 65279 && (e = e.slice(1)), e),
  ye = (e, t, n, r) => {
    ((e.prototype = Object.create(t.prototype, r)),
      Object.defineProperty(e.prototype, `constructor`, {
        value: e,
        writable: !0,
        enumerable: !1,
        configurable: !0,
      }),
      Object.defineProperty(e, `super`, { value: t.prototype }),
      n && Object.assign(e.prototype, n));
  },
  be = (e, t, n, i) => {
    let a,
      o,
      s,
      c = {};
    if (((t ||= {}), e == null)) return t;
    do {
      for (a = Object.getOwnPropertyNames(e), o = a.length; o-- > 0;)
        ((s = a[o]), (!i || i(s, e, t)) && !c[s] && ((t[s] = e[s]), (c[s] = !0)));
      e = n !== !1 && r(e);
    } while (e && (!n || n(e, t)) && e !== Object.prototype);
    return t;
  },
  xe = (e, t, n) => {
    ((e = String(e)), (n === void 0 || n > e.length) && (n = e.length), (n -= t.length));
    let r = e.indexOf(t, n);
    return r !== -1 && r === n;
  },
  Se = e => {
    if (!e) return null;
    if (l(e)) return e;
    let t = e.length;
    if (!g(t)) return null;
    let n = Array(t);
    for (; t-- > 0;) n[t] = e[t];
    return n;
  },
  Ce = (
    e => t =>
      e && t instanceof e
  )(typeof Uint8Array < `u` && r(Uint8Array)),
  we = (e, t) => {
    let n = (e && e[i]).call(e),
      r;
    for (; (r = n.next()) && !r.done;) {
      let n = r.value;
      t.call(e, n[0], n[1]);
    }
  },
  Te = (e, t) => {
    let n,
      r = [];
    for (; (n = e.exec(t)) !== null;) r.push(n);
    return r;
  },
  Ee = s(`HTMLFormElement`),
  De = e =>
    e.toLowerCase().replace(/[-_\s]([a-z\d])(\w*)/g, function (e, t, n) {
      return t.toUpperCase() + n;
    }),
  Oe = (
    ({ hasOwnProperty: e }) =>
    (t, n) =>
      e.call(t, n)
  )(Object.prototype),
  ke = s(`RegExp`),
  Ae = (e, t) => {
    let n = Object.getOwnPropertyDescriptors(e),
      r = {};
    (w(n, (n, i) => {
      let a;
      (a = t(n, i, e)) !== !1 && (r[i] = a || n);
    }),
      Object.defineProperties(e, r));
  },
  je = e => {
    Ae(e, (t, n) => {
      if (h(e) && [`arguments`, `caller`, `callee`].indexOf(n) !== -1) return !1;
      let r = e[n];
      if (h(r)) {
        if (((t.enumerable = !1), `writable` in t)) {
          t.writable = !1;
          return;
        }
        t.set ||= () => {
          throw Error(`Can not rewrite read-only method '` + n + `'`);
        };
      }
    });
  },
  Me = (e, t) => {
    let n = {},
      r = e => {
        e.forEach(e => {
          n[e] = !0;
        });
      };
    return (l(e) ? r(e) : r(String(e).split(t)), n);
  },
  Ne = () => {},
  Pe = (e, t) => (e != null && Number.isFinite((e = +e)) ? e : t);
function Fe(e) {
  return !!(e && h(e.append) && e[a] === `FormData` && e[i]);
}
var Ie = e => {
    let t = Array(10),
      n = (e, r) => {
        if (_(e)) {
          if (t.indexOf(e) >= 0) return;
          if (d(e)) return e;
          if (!(`toJSON` in e)) {
            t[r] = e;
            let i = l(e) ? [] : {};
            return (
              w(e, (e, t) => {
                let a = n(e, r + 1);
                !u(a) && (i[t] = a);
              }),
              (t[r] = void 0),
              i
            );
          }
        }
        return e;
      };
    return n(e, 0);
  },
  Le = s(`AsyncFunction`),
  Re = e => e && (_(e) || h(e)) && h(e.then) && h(e.catch),
  ze = ((e, t) =>
    e
      ? setImmediate
      : t
        ? ((e, t) => (
            T.addEventListener(
              `message`,
              ({ source: n, data: r }) => {
                n === T && r === e && t.length && t.shift()();
              },
              !1
            ),
            n => {
              (t.push(n), T.postMessage(e, `*`));
            }
          ))(`axios@${Math.random()}`, [])
        : e => setTimeout(e))(typeof setImmediate == `function`, h(T.postMessage)),
  E = {
    isArray: l,
    isArrayBuffer: f,
    isBuffer: d,
    isFormData: se,
    isArrayBufferView: p,
    isString: m,
    isNumber: g,
    isBoolean: v,
    isObject: _,
    isPlainObject: y,
    isEmptyObject: ee,
    isReadableStream: le,
    isRequest: ue,
    isResponse: de,
    isHeaders: fe,
    isUndefined: u,
    isDate: b,
    isFile: x,
    isReactNativeBlob: S,
    isReactNative: C,
    isBlob: te,
    isRegExp: ke,
    isFunction: h,
    isStream: re,
    isURLSearchParams: ce,
    isTypedArray: Ce,
    isFileList: ne,
    forEach: w,
    merge: ge,
    extend: _e,
    trim: pe,
    stripBOM: ve,
    inherits: ye,
    toFlatObject: be,
    kindOf: o,
    kindOfTest: s,
    endsWith: xe,
    toArray: Se,
    forEachEntry: we,
    matchAll: Te,
    isHTMLForm: Ee,
    hasOwnProperty: Oe,
    hasOwnProp: Oe,
    reduceDescriptors: Ae,
    freezeMethods: je,
    toObjectSet: Me,
    toCamelCase: De,
    noop: Ne,
    toFiniteNumber: Pe,
    findKey: me,
    global: T,
    isContextDefined: he,
    isSpecCompliantForm: Fe,
    toJSONObject: Ie,
    isAsyncFn: Le,
    isThenable: Re,
    setImmediate: ze,
    asap: typeof queueMicrotask < `u` ? queueMicrotask.bind(T) : (typeof process < `u` && process.nextTick) || ze,
    isIterable: e => e != null && h(e[i]),
  },
  D = class e extends Error {
    static from(t, n, r, i, a, o) {
      let s = new e(t.message, n || t.code, r, i, a);
      return (
        (s.cause = t),
        (s.name = t.name),
        t.status != null && s.status == null && (s.status = t.status),
        o && Object.assign(s, o),
        s
      );
    }
    constructor(e, t, n, r, i) {
      (super(e),
        Object.defineProperty(this, `message`, { value: e, enumerable: !0, writable: !0, configurable: !0 }),
        (this.name = `AxiosError`),
        (this.isAxiosError = !0),
        t && (this.code = t),
        n && (this.config = n),
        r && (this.request = r),
        i && ((this.response = i), (this.status = i.status)));
    }
    toJSON() {
      return {
        message: this.message,
        name: this.name,
        description: this.description,
        number: this.number,
        fileName: this.fileName,
        lineNumber: this.lineNumber,
        columnNumber: this.columnNumber,
        stack: this.stack,
        config: E.toJSONObject(this.config),
        code: this.code,
        status: this.status,
      };
    }
  };
((D.ERR_BAD_OPTION_VALUE = `ERR_BAD_OPTION_VALUE`),
  (D.ERR_BAD_OPTION = `ERR_BAD_OPTION`),
  (D.ECONNABORTED = `ECONNABORTED`),
  (D.ETIMEDOUT = `ETIMEDOUT`),
  (D.ERR_NETWORK = `ERR_NETWORK`),
  (D.ERR_FR_TOO_MANY_REDIRECTS = `ERR_FR_TOO_MANY_REDIRECTS`),
  (D.ERR_DEPRECATED = `ERR_DEPRECATED`),
  (D.ERR_BAD_RESPONSE = `ERR_BAD_RESPONSE`),
  (D.ERR_BAD_REQUEST = `ERR_BAD_REQUEST`),
  (D.ERR_CANCELED = `ERR_CANCELED`),
  (D.ERR_NOT_SUPPORT = `ERR_NOT_SUPPORT`),
  (D.ERR_INVALID_URL = `ERR_INVALID_URL`),
  (D.ERR_FORM_DATA_DEPTH_EXCEEDED = `ERR_FORM_DATA_DEPTH_EXCEEDED`));
function O(e) {
  return E.isPlainObject(e) || E.isArray(e);
}
function Be(e) {
  return E.endsWith(e, `[]`) ? e.slice(0, -2) : e;
}
function k(e, t, n) {
  return e
    ? e
        .concat(t)
        .map(function (e, t) {
          return ((e = Be(e)), !n && t ? `[` + e + `]` : e);
        })
        .join(n ? `.` : ``)
    : t;
}
function Ve(e) {
  return E.isArray(e) && !e.some(O);
}
var He = E.toFlatObject(E, {}, null, function (e) {
  return /^is[A-Z]/.test(e);
});
function A(e, t, n) {
  if (!E.isObject(e)) throw TypeError(`target must be an object`);
  ((t ||= new FormData()),
    (n = E.toFlatObject(n, { metaTokens: !0, dots: !1, indexes: !1 }, !1, function (e, t) {
      return !E.isUndefined(t[e]);
    })));
  let r = n.metaTokens,
    i = n.visitor || d,
    a = n.dots,
    o = n.indexes,
    s = n.Blob || (typeof Blob < `u` && Blob),
    c = n.maxDepth === void 0 ? 100 : n.maxDepth,
    l = s && E.isSpecCompliantForm(t);
  if (!E.isFunction(i)) throw TypeError(`visitor must be a function`);
  function u(e) {
    if (e === null) return ``;
    if (E.isDate(e)) return e.toISOString();
    if (E.isBoolean(e)) return e.toString();
    if (!l && E.isBlob(e)) throw new D(`Blob is not supported. Use a Buffer instead.`);
    return E.isArrayBuffer(e) || E.isTypedArray(e)
      ? l && typeof Blob == `function`
        ? new Blob([e])
        : Buffer.from(e)
      : e;
  }
  function d(e, n, i) {
    let s = e;
    if (E.isReactNative(t) && E.isReactNativeBlob(e)) return (t.append(k(i, n, a), u(e)), !1);
    if (e && !i && typeof e == `object`) {
      if (E.endsWith(n, `{}`)) ((n = r ? n : n.slice(0, -2)), (e = JSON.stringify(e)));
      else if ((E.isArray(e) && Ve(e)) || ((E.isFileList(e) || E.endsWith(n, `[]`)) && (s = E.toArray(e))))
        return (
          (n = Be(n)),
          s.forEach(function (e, r) {
            !(E.isUndefined(e) || e === null) && t.append(o === !0 ? k([n], r, a) : o === null ? n : n + `[]`, u(e));
          }),
          !1
        );
    }
    return O(e) ? !0 : (t.append(k(i, n, a), u(e)), !1);
  }
  let f = [],
    p = Object.assign(He, { defaultVisitor: d, convertValue: u, isVisitable: O });
  function m(e, n, r = 0) {
    if (!E.isUndefined(e)) {
      if (r > c)
        throw new D(`Object is too deeply nested (` + r + ` levels). Max depth: ` + c, D.ERR_FORM_DATA_DEPTH_EXCEEDED);
      if (f.indexOf(e) !== -1) throw Error(`Circular reference detected in ` + n.join(`.`));
      (f.push(e),
        E.forEach(e, function (e, a) {
          (!(E.isUndefined(e) || e === null) && i.call(t, e, E.isString(a) ? a.trim() : a, n, p)) === !0 &&
            m(e, n ? n.concat(a) : [a], r + 1);
        }),
        f.pop());
    }
  }
  if (!E.isObject(e)) throw TypeError(`data must be an object`);
  return (m(e), t);
}
function Ue(e) {
  let t = { '!': `%21`, "'": `%27`, '(': `%28`, ')': `%29`, '~': `%7E`, '%20': `+` };
  return encodeURIComponent(e).replace(/[!'()~]|%20/g, function (e) {
    return t[e];
  });
}
function We(e, t) {
  ((this._pairs = []), e && A(e, this, t));
}
var Ge = We.prototype;
((Ge.append = function (e, t) {
  this._pairs.push([e, t]);
}),
  (Ge.toString = function (e) {
    let t = e
      ? function (t) {
          return e.call(this, t, Ue);
        }
      : Ue;
    return this._pairs
      .map(function (e) {
        return t(e[0]) + `=` + t(e[1]);
      }, ``)
      .join(`&`);
  }));
function Ke(e) {
  return encodeURIComponent(e).replace(/%3A/gi, `:`).replace(/%24/g, `$`).replace(/%2C/gi, `,`).replace(/%20/g, `+`);
}
function qe(e, t, n) {
  if (!t) return e;
  let r = (n && n.encode) || Ke,
    i = E.isFunction(n) ? { serialize: n } : n,
    a = i && i.serialize,
    o;
  if (((o = a ? a(t, i) : E.isURLSearchParams(t) ? t.toString() : new We(t, i).toString(r)), o)) {
    let t = e.indexOf(`#`);
    (t !== -1 && (e = e.slice(0, t)), (e += (e.indexOf(`?`) === -1 ? `?` : `&`) + o));
  }
  return e;
}
var Je = class {
    constructor() {
      this.handlers = [];
    }
    use(e, t, n) {
      return (
        this.handlers.push({
          fulfilled: e,
          rejected: t,
          synchronous: n ? n.synchronous : !1,
          runWhen: n ? n.runWhen : null,
        }),
        this.handlers.length - 1
      );
    }
    eject(e) {
      this.handlers[e] && (this.handlers[e] = null);
    }
    clear() {
      this.handlers &&= [];
    }
    forEach(e) {
      E.forEach(this.handlers, function (t) {
        t !== null && e(t);
      });
    }
  },
  Ye = {
    silentJSONParsing: !0,
    forcedJSONParsing: !0,
    clarifyTimeoutError: !1,
    legacyInterceptorReqResOrdering: !0,
  },
  Xe = {
    isBrowser: !0,
    classes: {
      URLSearchParams: typeof URLSearchParams < `u` ? URLSearchParams : We,
      FormData: typeof FormData < `u` ? FormData : null,
      Blob: typeof Blob < `u` ? Blob : null,
    },
    protocols: [`http`, `https`, `file`, `blob`, `url`, `data`],
  },
  Ze = e({
    hasBrowserEnv: () => Qe,
    hasStandardBrowserEnv: () => et,
    hasStandardBrowserWebWorkerEnv: () => tt,
    navigator: () => $e,
    origin: () => nt,
  }),
  Qe = typeof window < `u` && typeof document < `u`,
  $e = (typeof navigator == `object` && navigator) || void 0,
  et = Qe && (!$e || [`ReactNative`, `NativeScript`, `NS`].indexOf($e.product) < 0),
  tt = typeof WorkerGlobalScope < `u` && self instanceof WorkerGlobalScope && typeof self.importScripts == `function`,
  nt = (Qe && window.location.href) || `http://localhost`,
  j = { ...Ze, ...Xe };
function rt(e, t) {
  return A(e, new j.classes.URLSearchParams(), {
    visitor: function (e, t, n, r) {
      return j.isNode && E.isBuffer(e)
        ? (this.append(t, e.toString(`base64`)), !1)
        : r.defaultVisitor.apply(this, arguments);
    },
    ...t,
  });
}
function it(e) {
  return E.matchAll(/\w+|\[(\w*)]/g, e).map(e => (e[0] === `[]` ? `` : e[1] || e[0]));
}
function at(e) {
  let t = {},
    n = Object.keys(e),
    r,
    i = n.length,
    a;
  for (r = 0; r < i; r++) ((a = n[r]), (t[a] = e[a]));
  return t;
}
function ot(e) {
  function t(e, n, r, i) {
    let a = e[i++];
    if (a === `__proto__`) return !0;
    let o = Number.isFinite(+a),
      s = i >= e.length;
    return (
      (a = !a && E.isArray(r) ? r.length : a),
      s
        ? (E.hasOwnProp(r, a) ? (r[a] = E.isArray(r[a]) ? r[a].concat(n) : [r[a], n]) : (r[a] = n), !o)
        : ((!r[a] || !E.isObject(r[a])) && (r[a] = []), t(e, n, r[a], i) && E.isArray(r[a]) && (r[a] = at(r[a])), !o)
    );
  }
  if (E.isFormData(e) && E.isFunction(e.entries)) {
    let n = {};
    return (
      E.forEachEntry(e, (e, r) => {
        t(it(e), r, n, 0);
      }),
      n
    );
  }
  return null;
}
var M = (e, t) => (e != null && E.hasOwnProp(e, t) ? e[t] : void 0);
function st(e, t, n) {
  if (E.isString(e))
    try {
      return ((t || JSON.parse)(e), E.trim(e));
    } catch (e) {
      if (e.name !== `SyntaxError`) throw e;
    }
  return (n || JSON.stringify)(e);
}
var N = {
  transitional: Ye,
  adapter: [`xhr`, `http`, `fetch`],
  transformRequest: [
    function (e, t) {
      let n = t.getContentType() || ``,
        r = n.indexOf(`application/json`) > -1,
        i = E.isObject(e);
      if ((i && E.isHTMLForm(e) && (e = new FormData(e)), E.isFormData(e))) return r ? JSON.stringify(ot(e)) : e;
      if (E.isArrayBuffer(e) || E.isBuffer(e) || E.isStream(e) || E.isFile(e) || E.isBlob(e) || E.isReadableStream(e))
        return e;
      if (E.isArrayBufferView(e)) return e.buffer;
      if (E.isURLSearchParams(e))
        return (t.setContentType(`application/x-www-form-urlencoded;charset=utf-8`, !1), e.toString());
      let a;
      if (i) {
        let t = M(this, `formSerializer`);
        if (n.indexOf(`application/x-www-form-urlencoded`) > -1) return rt(e, t).toString();
        if ((a = E.isFileList(e)) || n.indexOf(`multipart/form-data`) > -1) {
          let n = M(this, `env`),
            r = n && n.FormData;
          return A(a ? { 'files[]': e } : e, r && new r(), t);
        }
      }
      return i || r ? (t.setContentType(`application/json`, !1), st(e)) : e;
    },
  ],
  transformResponse: [
    function (e) {
      let t = M(this, `transitional`) || N.transitional,
        n = t && t.forcedJSONParsing,
        r = M(this, `responseType`),
        i = r === `json`;
      if (E.isResponse(e) || E.isReadableStream(e)) return e;
      if (e && E.isString(e) && ((n && !r) || i)) {
        let n = !(t && t.silentJSONParsing) && i;
        try {
          return JSON.parse(e, M(this, `parseReviver`));
        } catch (e) {
          if (n) throw e.name === `SyntaxError` ? D.from(e, D.ERR_BAD_RESPONSE, this, null, M(this, `response`)) : e;
        }
      }
      return e;
    },
  ],
  timeout: 0,
  xsrfCookieName: `XSRF-TOKEN`,
  xsrfHeaderName: `X-XSRF-TOKEN`,
  maxContentLength: -1,
  maxBodyLength: -1,
  env: { FormData: j.classes.FormData, Blob: j.classes.Blob },
  validateStatus: function (e) {
    return e >= 200 && e < 300;
  },
  headers: { common: { Accept: `application/json, text/plain, */*`, 'Content-Type': void 0 } },
};
E.forEach([`delete`, `get`, `head`, `post`, `put`, `patch`], e => {
  N.headers[e] = {};
});
var ct = E.toObjectSet([
    `age`,
    `authorization`,
    `content-length`,
    `content-type`,
    `etag`,
    `expires`,
    `from`,
    `host`,
    `if-modified-since`,
    `if-unmodified-since`,
    `last-modified`,
    `location`,
    `max-forwards`,
    `proxy-authorization`,
    `referer`,
    `retry-after`,
    `user-agent`,
  ]),
  lt = e => {
    let t = {},
      n,
      r,
      i;
    return (
      e &&
        e
          .split(
            `
`
          )
          .forEach(function (e) {
            ((i = e.indexOf(`:`)),
              (n = e.substring(0, i).trim().toLowerCase()),
              (r = e.substring(i + 1).trim()),
              !(!n || (t[n] && ct[n])) &&
                (n === `set-cookie` ? (t[n] ? t[n].push(r) : (t[n] = [r])) : (t[n] = t[n] ? t[n] + `, ` + r : r)));
          }),
      t
    );
  },
  ut = Symbol(`internals`),
  dt = /[^\x09\x20-\x7E\x80-\xFF]/g;
function ft(e) {
  let t = 0,
    n = e.length;
  for (; t < n;) {
    let n = e.charCodeAt(t);
    if (n !== 9 && n !== 32) break;
    t += 1;
  }
  for (; n > t;) {
    let t = e.charCodeAt(n - 1);
    if (t !== 9 && t !== 32) break;
    --n;
  }
  return t === 0 && n === e.length ? e : e.slice(t, n);
}
function P(e) {
  return e && String(e).trim().toLowerCase();
}
function pt(e) {
  return ft(e.replace(dt, ``));
}
function F(e) {
  return e === !1 || e == null ? e : E.isArray(e) ? e.map(F) : pt(String(e));
}
function mt(e) {
  let t = Object.create(null),
    n = /([^\s,;=]+)\s*(?:=\s*([^,;]+))?/g,
    r;
  for (; (r = n.exec(e));) t[r[1]] = r[2];
  return t;
}
var ht = e => /^[-_a-zA-Z0-9^`|~,!#$%&'*+.]+$/.test(e.trim());
function gt(e, t, n, r, i) {
  if (E.isFunction(r)) return r.call(this, t, n);
  if ((i && (t = n), E.isString(t))) {
    if (E.isString(r)) return t.indexOf(r) !== -1;
    if (E.isRegExp(r)) return r.test(t);
  }
}
function _t(e) {
  return e
    .trim()
    .toLowerCase()
    .replace(/([a-z\d])(\w*)/g, (e, t, n) => t.toUpperCase() + n);
}
function vt(e, t) {
  let n = E.toCamelCase(` ` + t);
  [`get`, `set`, `has`].forEach(r => {
    Object.defineProperty(e, r + n, {
      value: function (e, n, i) {
        return this[r].call(this, t, e, n, i);
      },
      configurable: !0,
    });
  });
}
var I = class {
  constructor(e) {
    e && this.set(e);
  }
  set(e, t, n) {
    let r = this;
    function i(e, t, n) {
      let i = P(t);
      if (!i) throw Error(`header name must be a non-empty string`);
      let a = E.findKey(r, i);
      (!a || r[a] === void 0 || n === !0 || (n === void 0 && r[a] !== !1)) && (r[a || t] = F(e));
    }
    let a = (e, t) => E.forEach(e, (e, n) => i(e, n, t));
    if (E.isPlainObject(e) || e instanceof this.constructor) a(e, t);
    else if (E.isString(e) && (e = e.trim()) && !ht(e)) a(lt(e), t);
    else if (E.isObject(e) && E.isIterable(e)) {
      let n = {},
        r,
        i;
      for (let t of e) {
        if (!E.isArray(t)) throw TypeError(`Object iterator must return a key-value pair`);
        n[(i = t[0])] = (r = n[i]) ? (E.isArray(r) ? [...r, t[1]] : [r, t[1]]) : t[1];
      }
      a(n, t);
    } else e != null && i(t, e, n);
    return this;
  }
  get(e, t) {
    if (((e = P(e)), e)) {
      let n = E.findKey(this, e);
      if (n) {
        let e = this[n];
        if (!t) return e;
        if (t === !0) return mt(e);
        if (E.isFunction(t)) return t.call(this, e, n);
        if (E.isRegExp(t)) return t.exec(e);
        throw TypeError(`parser must be boolean|regexp|function`);
      }
    }
  }
  has(e, t) {
    if (((e = P(e)), e)) {
      let n = E.findKey(this, e);
      return !!(n && this[n] !== void 0 && (!t || gt(this, this[n], n, t)));
    }
    return !1;
  }
  delete(e, t) {
    let n = this,
      r = !1;
    function i(e) {
      if (((e = P(e)), e)) {
        let i = E.findKey(n, e);
        i && (!t || gt(n, n[i], i, t)) && (delete n[i], (r = !0));
      }
    }
    return (E.isArray(e) ? e.forEach(i) : i(e), r);
  }
  clear(e) {
    let t = Object.keys(this),
      n = t.length,
      r = !1;
    for (; n--;) {
      let i = t[n];
      (!e || gt(this, this[i], i, e, !0)) && (delete this[i], (r = !0));
    }
    return r;
  }
  normalize(e) {
    let t = this,
      n = {};
    return (
      E.forEach(this, (r, i) => {
        let a = E.findKey(n, i);
        if (a) {
          ((t[a] = F(r)), delete t[i]);
          return;
        }
        let o = e ? _t(i) : String(i).trim();
        (o !== i && delete t[i], (t[o] = F(r)), (n[o] = !0));
      }),
      this
    );
  }
  concat(...e) {
    return this.constructor.concat(this, ...e);
  }
  toJSON(e) {
    let t = Object.create(null);
    return (
      E.forEach(this, (n, r) => {
        n != null && n !== !1 && (t[r] = e && E.isArray(n) ? n.join(`, `) : n);
      }),
      t
    );
  }
  [Symbol.iterator]() {
    return Object.entries(this.toJSON())[Symbol.iterator]();
  }
  toString() {
    return Object.entries(this.toJSON()).map(([e, t]) => e + `: ` + t).join(`
`);
  }
  getSetCookie() {
    return this.get(`set-cookie`) || [];
  }
  get [Symbol.toStringTag]() {
    return `AxiosHeaders`;
  }
  static from(e) {
    return e instanceof this ? e : new this(e);
  }
  static concat(e, ...t) {
    let n = new this(e);
    return (t.forEach(e => n.set(e)), n);
  }
  static accessor(e) {
    let t = (this[ut] = this[ut] = { accessors: {} }).accessors,
      n = this.prototype;
    function r(e) {
      let r = P(e);
      t[r] || (vt(n, e), (t[r] = !0));
    }
    return (E.isArray(e) ? e.forEach(r) : r(e), this);
  }
};
(I.accessor([`Content-Type`, `Content-Length`, `Accept`, `Accept-Encoding`, `User-Agent`, `Authorization`]),
  E.reduceDescriptors(I.prototype, ({ value: e }, t) => {
    let n = t[0].toUpperCase() + t.slice(1);
    return {
      get: () => e,
      set(e) {
        this[n] = e;
      },
    };
  }),
  E.freezeMethods(I));
function yt(e, t) {
  let n = this || N,
    r = t || n,
    i = I.from(r.headers),
    a = r.data;
  return (
    E.forEach(e, function (e) {
      a = e.call(n, a, i.normalize(), t ? t.status : void 0);
    }),
    i.normalize(),
    a
  );
}
function bt(e) {
  return !!(e && e.__CANCEL__);
}
var L = class extends D {
  constructor(e, t, n) {
    (super(e ?? `canceled`, D.ERR_CANCELED, t, n), (this.name = `CanceledError`), (this.__CANCEL__ = !0));
  }
};
function xt(e, t, n) {
  let r = n.config.validateStatus;
  !n.status || !r || r(n.status)
    ? e(n)
    : t(
        new D(
          `Request failed with status code ` + n.status,
          [D.ERR_BAD_REQUEST, D.ERR_BAD_RESPONSE][Math.floor(n.status / 100) - 4],
          n.config,
          n.request,
          n
        )
      );
}
function St(e) {
  let t = /^([-+\w]{1,25})(:?\/\/|:)/.exec(e);
  return (t && t[1]) || ``;
}
function Ct(e, t) {
  e ||= 10;
  let n = Array(e),
    r = Array(e),
    i = 0,
    a = 0,
    o;
  return (
    (t = t === void 0 ? 1e3 : t),
    function (s) {
      let c = Date.now(),
        l = r[a];
      ((o ||= c), (n[i] = s), (r[i] = c));
      let u = a,
        d = 0;
      for (; u !== i;) ((d += n[u++]), (u %= e));
      if (((i = (i + 1) % e), i === a && (a = (a + 1) % e), c - o < t)) return;
      let f = l && c - l;
      return f ? Math.round((d * 1e3) / f) : void 0;
    }
  );
}
function wt(e, t) {
  let n = 0,
    r = 1e3 / t,
    i,
    a,
    o = (t, r = Date.now()) => {
      ((n = r), (i = null), (a &&= (clearTimeout(a), null)), e(...t));
    };
  return [
    (...e) => {
      let t = Date.now(),
        s = t - n;
      s >= r
        ? o(e, t)
        : ((i = e),
          (a ||= setTimeout(() => {
            ((a = null), o(i));
          }, r - s)));
    },
    () => i && o(i),
  ];
}
var R = (e, t, n = 3) => {
    let r = 0,
      i = Ct(50, 250);
    return wt(n => {
      let a = n.loaded,
        o = n.lengthComputable ? n.total : void 0,
        s = o == null ? a : Math.min(a, o),
        c = Math.max(0, s - r),
        l = i(c);
      ((r = Math.max(r, s)),
        e({
          loaded: s,
          total: o,
          progress: o ? s / o : void 0,
          bytes: c,
          rate: l || void 0,
          estimated: l && o ? (o - s) / l : void 0,
          event: n,
          lengthComputable: o != null,
          [t ? `download` : `upload`]: !0,
        }));
    }, n);
  },
  Tt = (e, t) => {
    let n = e != null;
    return [r => t[0]({ lengthComputable: n, total: e, loaded: r }), t[1]];
  },
  Et =
    e =>
    (...t) =>
      E.asap(() => e(...t)),
  Dt = j.hasStandardBrowserEnv
    ? ((e, t) => n => (
        (n = new URL(n, j.origin)),
        e.protocol === n.protocol && e.host === n.host && (t || e.port === n.port)
      ))(new URL(j.origin), j.navigator && /(msie|trident)/i.test(j.navigator.userAgent))
    : () => !0,
  Ot = j.hasStandardBrowserEnv
    ? {
        write(e, t, n, r, i, a, o) {
          if (typeof document > `u`) return;
          let s = [`${e}=${encodeURIComponent(t)}`];
          (E.isNumber(n) && s.push(`expires=${new Date(n).toUTCString()}`),
            E.isString(r) && s.push(`path=${r}`),
            E.isString(i) && s.push(`domain=${i}`),
            a === !0 && s.push(`secure`),
            E.isString(o) && s.push(`SameSite=${o}`),
            (document.cookie = s.join(`; `)));
        },
        read(e) {
          if (typeof document > `u`) return null;
          let t = document.cookie.match(RegExp(`(?:^|; )` + e + `=([^;]*)`));
          return t ? decodeURIComponent(t[1]) : null;
        },
        remove(e) {
          this.write(e, ``, Date.now() - 864e5, `/`);
        },
      }
    : {
        write() {},
        read() {
          return null;
        },
        remove() {},
      };
function kt(e) {
  return typeof e == `string` ? /^([a-z][a-z\d+\-.]*:)?\/\//i.test(e) : !1;
}
function At(e, t) {
  return t ? e.replace(/\/?\/$/, ``) + `/` + t.replace(/^\/+/, ``) : e;
}
function jt(e, t, n) {
  let r = !kt(t);
  return e && (r || n === !1) ? At(e, t) : t;
}
var Mt = e => (e instanceof I ? { ...e } : e);
function z(e, t) {
  t ||= {};
  let n = {};
  function r(e, t, n, r) {
    return E.isPlainObject(e) && E.isPlainObject(t)
      ? E.merge.call({ caseless: r }, e, t)
      : E.isPlainObject(t)
        ? E.merge({}, t)
        : E.isArray(t)
          ? t.slice()
          : t;
  }
  function i(e, t, n, i) {
    if (!E.isUndefined(t)) return r(e, t, n, i);
    if (!E.isUndefined(e)) return r(void 0, e, n, i);
  }
  function a(e, t) {
    if (!E.isUndefined(t)) return r(void 0, t);
  }
  function o(e, t) {
    if (!E.isUndefined(t)) return r(void 0, t);
    if (!E.isUndefined(e)) return r(void 0, e);
  }
  function s(n, i, a) {
    if (E.hasOwnProp(t, a)) return r(n, i);
    if (E.hasOwnProp(e, a)) return r(void 0, n);
  }
  let c = {
    url: a,
    method: a,
    data: a,
    baseURL: o,
    transformRequest: o,
    transformResponse: o,
    paramsSerializer: o,
    timeout: o,
    timeoutMessage: o,
    withCredentials: o,
    withXSRFToken: o,
    adapter: o,
    responseType: o,
    xsrfCookieName: o,
    xsrfHeaderName: o,
    onUploadProgress: o,
    onDownloadProgress: o,
    decompress: o,
    maxContentLength: o,
    maxBodyLength: o,
    beforeRedirect: o,
    transport: o,
    httpAgent: o,
    httpsAgent: o,
    cancelToken: o,
    socketPath: o,
    responseEncoding: o,
    validateStatus: s,
    headers: (e, t, n) => i(Mt(e), Mt(t), n, !0),
  };
  return (
    E.forEach(Object.keys({ ...e, ...t }), function (r) {
      if (r === `__proto__` || r === `constructor` || r === `prototype`) return;
      let a = E.hasOwnProp(c, r) ? c[r] : i,
        o = a(E.hasOwnProp(e, r) ? e[r] : void 0, E.hasOwnProp(t, r) ? t[r] : void 0, r);
      (E.isUndefined(o) && a !== s) || (n[r] = o);
    }),
    n
  );
}
var Nt = e => {
    let t = z({}, e),
      { data: n, withXSRFToken: r, xsrfHeaderName: i, xsrfCookieName: a, headers: o, auth: s } = t;
    if (
      ((t.headers = o = I.from(o)),
      (t.url = qe(jt(t.baseURL, t.url, t.allowAbsoluteUrls), e.params, e.paramsSerializer)),
      s &&
        o.set(
          `Authorization`,
          `Basic ` + btoa((s.username || ``) + `:` + (s.password ? unescape(encodeURIComponent(s.password)) : ``))
        ),
      E.isFormData(n))
    ) {
      if (j.hasStandardBrowserEnv || j.hasStandardBrowserWebWorkerEnv) o.setContentType(void 0);
      else if (E.isFunction(n.getHeaders)) {
        let e = n.getHeaders(),
          t = [`content-type`, `content-length`];
        Object.entries(e).forEach(([e, n]) => {
          t.includes(e.toLowerCase()) && o.set(e, n);
        });
      }
    }
    if (j.hasStandardBrowserEnv && (E.isFunction(r) && (r = r(t)), r === !0 || (r == null && Dt(t.url)))) {
      let e = i && a && Ot.read(a);
      e && o.set(i, e);
    }
    return t;
  },
  Pt =
    typeof XMLHttpRequest < `u` &&
    function (e) {
      return new Promise(function (t, n) {
        let r = Nt(e),
          i = r.data,
          a = I.from(r.headers).normalize(),
          { responseType: o, onUploadProgress: s, onDownloadProgress: c } = r,
          l,
          u,
          d,
          f,
          p;
        function m() {
          (f && f(),
            p && p(),
            r.cancelToken && r.cancelToken.unsubscribe(l),
            r.signal && r.signal.removeEventListener(`abort`, l));
        }
        let h = new XMLHttpRequest();
        (h.open(r.method.toUpperCase(), r.url, !0), (h.timeout = r.timeout));
        function g() {
          if (!h) return;
          let r = I.from(`getAllResponseHeaders` in h && h.getAllResponseHeaders());
          (xt(
            function (e) {
              (t(e), m());
            },
            function (e) {
              (n(e), m());
            },
            {
              data: !o || o === `text` || o === `json` ? h.responseText : h.response,
              status: h.status,
              statusText: h.statusText,
              headers: r,
              config: e,
              request: h,
            }
          ),
            (h = null));
        }
        (`onloadend` in h
          ? (h.onloadend = g)
          : (h.onreadystatechange = function () {
              !h ||
                h.readyState !== 4 ||
                (h.status === 0 && !(h.responseURL && h.responseURL.indexOf(`file:`) === 0)) ||
                setTimeout(g);
            }),
          (h.onabort = function () {
            h &&= (n(new D(`Request aborted`, D.ECONNABORTED, e, h)), null);
          }),
          (h.onerror = function (t) {
            let r = new D(t && t.message ? t.message : `Network Error`, D.ERR_NETWORK, e, h);
            ((r.event = t || null), n(r), (h = null));
          }),
          (h.ontimeout = function () {
            let t = r.timeout ? `timeout of ` + r.timeout + `ms exceeded` : `timeout exceeded`,
              i = r.transitional || Ye;
            (r.timeoutErrorMessage && (t = r.timeoutErrorMessage),
              n(new D(t, i.clarifyTimeoutError ? D.ETIMEDOUT : D.ECONNABORTED, e, h)),
              (h = null));
          }),
          i === void 0 && a.setContentType(null),
          `setRequestHeader` in h &&
            E.forEach(a.toJSON(), function (e, t) {
              h.setRequestHeader(t, e);
            }),
          E.isUndefined(r.withCredentials) || (h.withCredentials = !!r.withCredentials),
          o && o !== `json` && (h.responseType = r.responseType),
          c && (([d, p] = R(c, !0)), h.addEventListener(`progress`, d)),
          s &&
            h.upload &&
            (([u, f] = R(s)), h.upload.addEventListener(`progress`, u), h.upload.addEventListener(`loadend`, f)),
          (r.cancelToken || r.signal) &&
            ((l = t => {
              h &&= (n(!t || t.type ? new L(null, e, h) : t), h.abort(), null);
            }),
            r.cancelToken && r.cancelToken.subscribe(l),
            r.signal && (r.signal.aborted ? l() : r.signal.addEventListener(`abort`, l))));
        let _ = St(r.url);
        if (_ && j.protocols.indexOf(_) === -1) {
          n(new D(`Unsupported protocol ` + _ + `:`, D.ERR_BAD_REQUEST, e));
          return;
        }
        h.send(i || null);
      });
    },
  Ft = (e, t) => {
    let { length: n } = (e = e ? e.filter(Boolean) : []);
    if (t || n) {
      let n = new AbortController(),
        r,
        i = function (e) {
          if (!r) {
            ((r = !0), o());
            let t = e instanceof Error ? e : this.reason;
            n.abort(t instanceof D ? t : new L(t instanceof Error ? t.message : t));
          }
        },
        a =
          t &&
          setTimeout(() => {
            ((a = null), i(new D(`timeout of ${t}ms exceeded`, D.ETIMEDOUT)));
          }, t),
        o = () => {
          e &&=
            (a && clearTimeout(a),
            (a = null),
            e.forEach(e => {
              e.unsubscribe ? e.unsubscribe(i) : e.removeEventListener(`abort`, i);
            }),
            null);
        };
      e.forEach(e => e.addEventListener(`abort`, i));
      let { signal: s } = n;
      return ((s.unsubscribe = () => E.asap(o)), s);
    }
  },
  It = function* (e, t) {
    let n = e.byteLength;
    if (!t || n < t) {
      yield e;
      return;
    }
    let r = 0,
      i;
    for (; r < n;) ((i = r + t), yield e.slice(r, i), (r = i));
  },
  Lt = async function* (e, t) {
    for await (let n of Rt(e)) yield* It(n, t);
  },
  Rt = async function* (e) {
    if (e[Symbol.asyncIterator]) {
      yield* e;
      return;
    }
    let t = e.getReader();
    try {
      for (;;) {
        let { done: e, value: n } = await t.read();
        if (e) break;
        yield n;
      }
    } finally {
      await t.cancel();
    }
  },
  zt = (e, t, n, r) => {
    let i = Lt(e, t),
      a = 0,
      o,
      s = e => {
        o || ((o = !0), r && r(e));
      };
    return new ReadableStream(
      {
        async pull(e) {
          try {
            let { done: t, value: r } = await i.next();
            if (t) {
              (s(), e.close());
              return;
            }
            let o = r.byteLength;
            (n && n((a += o)), e.enqueue(new Uint8Array(r)));
          } catch (e) {
            throw (s(e), e);
          }
        },
        cancel(e) {
          return (s(e), i.return());
        },
      },
      { highWaterMark: 2 }
    );
  },
  Bt = 64 * 1024,
  { isFunction: B } = E,
  Vt = (({ Request: e, Response: t }) => ({ Request: e, Response: t }))(E.global),
  { ReadableStream: Ht, TextEncoder: Ut } = E.global,
  Wt = (e, ...t) => {
    try {
      return !!e(...t);
    } catch {
      return !1;
    }
  },
  Gt = e => {
    e = E.merge.call({ skipUndefined: !0 }, Vt, e);
    let { fetch: t, Request: n, Response: r } = e,
      i = t ? B(t) : typeof fetch == `function`,
      a = B(n),
      o = B(r);
    if (!i) return !1;
    let s = i && B(Ht),
      c =
        i &&
        (typeof Ut == `function`
          ? (
              e => t =>
                e.encode(t)
            )(new Ut())
          : async e => new Uint8Array(await new n(e).arrayBuffer())),
      l =
        a &&
        s &&
        Wt(() => {
          let e = !1,
            t = new n(j.origin, {
              body: new Ht(),
              method: `POST`,
              get duplex() {
                return ((e = !0), `half`);
              },
            }),
            r = t.headers.has(`Content-Type`);
          return (t.body != null && t.body.cancel(), e && !r);
        }),
      u = o && s && Wt(() => E.isReadableStream(new r(``).body)),
      d = { stream: u && (e => e.body) };
    i &&
      [`text`, `arrayBuffer`, `blob`, `formData`, `stream`].forEach(e => {
        !d[e] &&
          (d[e] = (t, n) => {
            let r = t && t[e];
            if (r) return r.call(t);
            throw new D(`Response type '${e}' is not supported`, D.ERR_NOT_SUPPORT, n);
          });
      });
    let f = async e => {
        if (e == null) return 0;
        if (E.isBlob(e)) return e.size;
        if (E.isSpecCompliantForm(e))
          return (await new n(j.origin, { method: `POST`, body: e }).arrayBuffer()).byteLength;
        if (E.isArrayBufferView(e) || E.isArrayBuffer(e)) return e.byteLength;
        if ((E.isURLSearchParams(e) && (e += ``), E.isString(e))) return (await c(e)).byteLength;
      },
      p = async (e, t) => E.toFiniteNumber(e.getContentLength()) ?? f(t);
    return async e => {
      let {
          url: i,
          method: o,
          data: s,
          signal: c,
          cancelToken: f,
          timeout: m,
          onDownloadProgress: h,
          onUploadProgress: g,
          responseType: _,
          headers: v,
          withCredentials: y = `same-origin`,
          fetchOptions: ee,
        } = Nt(e),
        b = t || fetch;
      _ = _ ? (_ + ``).toLowerCase() : `text`;
      let x = Ft([c, f && f.toAbortSignal()], m),
        S = null,
        C =
          x &&
          x.unsubscribe &&
          (() => {
            x.unsubscribe();
          }),
        te;
      try {
        if (g && l && o !== `get` && o !== `head` && (te = await p(v, s)) !== 0) {
          let e = new n(i, { method: `POST`, body: s, duplex: `half` }),
            t;
          if ((E.isFormData(s) && (t = e.headers.get(`content-type`)) && v.setContentType(t), e.body)) {
            let [t, n] = Tt(te, R(Et(g)));
            s = zt(e.body, Bt, t, n);
          }
        }
        E.isString(y) || (y = y ? `include` : `omit`);
        let t = a && `credentials` in n.prototype;
        if (E.isFormData(s)) {
          let e = v.getContentType();
          e && /^multipart\/form-data/i.test(e) && !/boundary=/i.test(e) && v.delete(`content-type`);
        }
        let c = {
          ...ee,
          signal: x,
          method: o.toUpperCase(),
          headers: v.normalize().toJSON(),
          body: s,
          duplex: `half`,
          credentials: t ? y : void 0,
        };
        S = a && new n(i, c);
        let f = await (a ? b(S, ee) : b(i, c)),
          m = u && (_ === `stream` || _ === `response`);
        if (u && (h || (m && C))) {
          let e = {};
          [`status`, `statusText`, `headers`].forEach(t => {
            e[t] = f[t];
          });
          let t = E.toFiniteNumber(f.headers.get(`content-length`)),
            [n, i] = (h && Tt(t, R(Et(h), !0))) || [];
          f = new r(
            zt(f.body, Bt, n, () => {
              (i && i(), C && C());
            }),
            e
          );
        }
        _ ||= `text`;
        let ne = await d[E.findKey(d, _) || `text`](f, e);
        return (
          !m && C && C(),
          await new Promise((t, n) => {
            xt(t, n, {
              data: ne,
              headers: I.from(f.headers),
              status: f.status,
              statusText: f.statusText,
              config: e,
              request: S,
            });
          })
        );
      } catch (t) {
        throw (
          C && C(),
          t && t.name === `TypeError` && /Load failed|fetch/i.test(t.message)
            ? Object.assign(new D(`Network Error`, D.ERR_NETWORK, e, S, t && t.response), {
                cause: t.cause || t,
              })
            : D.from(t, t && t.code, e, S, t && t.response)
        );
      }
    };
  },
  Kt = new Map(),
  qt = e => {
    let t = (e && e.env) || {},
      { fetch: n, Request: r, Response: i } = t,
      a = [r, i, n],
      o = a.length,
      s,
      c,
      l = Kt;
    for (; o--;) ((s = a[o]), (c = l.get(s)), c === void 0 && l.set(s, (c = o ? new Map() : Gt(t))), (l = c));
    return c;
  };
qt();
var Jt = { http: null, xhr: Pt, fetch: { get: qt } };
E.forEach(Jt, (e, t) => {
  if (e) {
    try {
      Object.defineProperty(e, `name`, { value: t });
    } catch {}
    Object.defineProperty(e, `adapterName`, { value: t });
  }
});
var Yt = e => `- ${e}`,
  Xt = e => E.isFunction(e) || e === null || e === !1;
function Zt(e, t) {
  e = E.isArray(e) ? e : [e];
  let { length: n } = e,
    r,
    i,
    a = {};
  for (let o = 0; o < n; o++) {
    r = e[o];
    let n;
    if (((i = r), !Xt(r) && ((i = Jt[(n = String(r)).toLowerCase()]), i === void 0)))
      throw new D(`Unknown adapter '${n}'`);
    if (i && (E.isFunction(i) || (i = i.get(t)))) break;
    a[n || `#` + o] = i;
  }
  if (!i) {
    let e = Object.entries(a).map(
      ([e, t]) => `adapter ${e} ` + (t === !1 ? `is not supported by the environment` : `is not available in the build`)
    );
    throw new D(
      `There is no suitable adapter to dispatch the request ` +
        (n
          ? e.length > 1
            ? `since :
` +
              e.map(Yt).join(`
`)
            : ` ` + Yt(e[0])
          : `as no adapter specified`),
      `ERR_NOT_SUPPORT`
    );
  }
  return i;
}
var Qt = { getAdapter: Zt, adapters: Jt };
function $t(e) {
  if ((e.cancelToken && e.cancelToken.throwIfRequested(), e.signal && e.signal.aborted)) throw new L(null, e);
}
function en(e) {
  return (
    $t(e),
    (e.headers = I.from(e.headers)),
    (e.data = yt.call(e, e.transformRequest)),
    [`post`, `put`, `patch`].indexOf(e.method) !== -1 &&
      e.headers.setContentType(`application/x-www-form-urlencoded`, !1),
    Qt.getAdapter(
      e.adapter || N.adapter,
      e
    )(e).then(
      function (t) {
        return ($t(e), (t.data = yt.call(e, e.transformResponse, t)), (t.headers = I.from(t.headers)), t);
      },
      function (t) {
        return (
          bt(t) ||
            ($t(e),
            t &&
              t.response &&
              ((t.response.data = yt.call(e, e.transformResponse, t.response)),
              (t.response.headers = I.from(t.response.headers)))),
          Promise.reject(t)
        );
      }
    )
  );
}
var AXIOS_VERSION = `1.15.1`,
  V = {};
[`object`, `boolean`, `number`, `function`, `string`, `symbol`].forEach((e, t) => {
  V[e] = function (n) {
    return typeof n === e || `a` + (t < 1 ? `n ` : ` `) + e;
  };
});
var nn = {};
((V.transitional = function (e, t, n) {
  function r(e, t) {
    return `[Axios v` + AXIOS_VERSION + `] Transitional option '` + e + `'` + t + (n ? `. ` + n : ``);
  }
  return (n, i, a) => {
    if (e === !1) throw new D(r(i, ` has been removed` + (t ? ` in ` + t : ``)), D.ERR_DEPRECATED);
    return (
      t &&
        !nn[i] &&
        ((nn[i] = !0),
        console.warn(r(i, ` has been deprecated since v` + t + ` and will be removed in the near future`))),
      e ? e(n, i, a) : !0
    );
  };
}),
  (V.spelling = function (e) {
    return (t, n) => (console.warn(`${n} is likely a misspelling of ${e}`), !0);
  }));
function rn(e, t, n) {
  if (typeof e != `object`) throw new D(`options must be an object`, D.ERR_BAD_OPTION_VALUE);
  let r = Object.keys(e),
    i = r.length;
  for (; i-- > 0;) {
    let a = r[i],
      o = t[a];
    if (o) {
      let t = e[a],
        n = t === void 0 || o(t, a, e);
      if (n !== !0) throw new D(`option ` + a + ` must be ` + n, D.ERR_BAD_OPTION_VALUE);
      continue;
    }
    if (n !== !0) throw new D(`Unknown option ` + a, D.ERR_BAD_OPTION);
  }
}
var H = { assertOptions: rn, validators: V },
  U = H.validators,
  W = class {
    constructor(e) {
      ((this.defaults = e || {}), (this.interceptors = { request: new Je(), response: new Je() }));
    }
    async request(e, t) {
      try {
        return await this._request(e, t);
      } catch (e) {
        if (e instanceof Error) {
          let t = {};
          Error.captureStackTrace ? Error.captureStackTrace(t) : (t = Error());
          let n = (() => {
            if (!t.stack) return ``;
            let e = t.stack.indexOf(`
`);
            return e === -1 ? `` : t.stack.slice(e + 1);
          })();
          try {
            if (!e.stack) e.stack = n;
            else if (n) {
              let t = n.indexOf(`
`),
                r =
                  t === -1
                    ? -1
                    : n.indexOf(
                        `
`,
                        t + 1
                      ),
                i = r === -1 ? `` : n.slice(r + 1);
              String(e.stack).endsWith(i) ||
                (e.stack +=
                  `
` + n);
            }
          } catch {}
        }
        throw e;
      }
    }
    _request(e, t) {
      (typeof e == `string` ? ((t ||= {}), (t.url = e)) : (t = e || {}), (t = z(this.defaults, t)));
      let { transitional: n, paramsSerializer: r, headers: i } = t;
      (n !== void 0 &&
        H.assertOptions(
          n,
          {
            silentJSONParsing: U.transitional(U.boolean),
            forcedJSONParsing: U.transitional(U.boolean),
            clarifyTimeoutError: U.transitional(U.boolean),
            legacyInterceptorReqResOrdering: U.transitional(U.boolean),
          },
          !1
        ),
        r != null &&
          (E.isFunction(r)
            ? (t.paramsSerializer = { serialize: r })
            : H.assertOptions(r, { encode: U.function, serialize: U.function }, !0)),
        t.allowAbsoluteUrls !== void 0 ||
          (this.defaults.allowAbsoluteUrls === void 0
            ? (t.allowAbsoluteUrls = !0)
            : (t.allowAbsoluteUrls = this.defaults.allowAbsoluteUrls)),
        H.assertOptions(t, { baseUrl: U.spelling(`baseURL`), withXsrfToken: U.spelling(`withXSRFToken`) }, !0),
        (t.method = (t.method || this.defaults.method || `get`).toLowerCase()));
      let a = i && E.merge(i.common, i[t.method]);
      (i &&
        E.forEach([`delete`, `get`, `head`, `post`, `put`, `patch`, `common`], e => {
          delete i[e];
        }),
        (t.headers = I.concat(a, i)));
      let o = [],
        s = !0;
      this.interceptors.request.forEach(function (e) {
        if (typeof e.runWhen == `function` && e.runWhen(t) === !1) return;
        s &&= e.synchronous;
        let n = t.transitional || Ye;
        n && n.legacyInterceptorReqResOrdering ? o.unshift(e.fulfilled, e.rejected) : o.push(e.fulfilled, e.rejected);
      });
      let c = [];
      this.interceptors.response.forEach(function (e) {
        c.push(e.fulfilled, e.rejected);
      });
      let l,
        u = 0,
        d;
      if (!s) {
        let e = [en.bind(this), void 0];
        for (e.unshift(...o), e.push(...c), d = e.length, l = Promise.resolve(t); u < d;) l = l.then(e[u++], e[u++]);
        return l;
      }
      d = o.length;
      let f = t;
      for (; u < d;) {
        let e = o[u++],
          t = o[u++];
        try {
          f = e(f);
        } catch (e) {
          t.call(this, e);
          break;
        }
      }
      try {
        l = en.call(this, f);
      } catch (e) {
        return Promise.reject(e);
      }
      for (u = 0, d = c.length; u < d;) l = l.then(c[u++], c[u++]);
      return l;
    }
    getUri(e) {
      return ((e = z(this.defaults, e)), qe(jt(e.baseURL, e.url, e.allowAbsoluteUrls), e.params, e.paramsSerializer));
    }
  };
(E.forEach([`delete`, `get`, `head`, `options`], function (e) {
  W.prototype[e] = function (t, n) {
    return this.request(z(n || {}, { method: e, url: t, data: (n || {}).data }));
  };
}),
  E.forEach([`post`, `put`, `patch`], function (e) {
    function t(t) {
      return function (n, r, i) {
        return this.request(
          z(i || {}, {
            method: e,
            headers: t ? { 'Content-Type': `multipart/form-data` } : {},
            url: n,
            data: r,
          })
        );
      };
    }
    ((W.prototype[e] = t()), (W.prototype[e + `Form`] = t(!0)));
  }));
var an = class e {
  constructor(e) {
    if (typeof e != `function`) throw TypeError(`executor must be a function.`);
    let t;
    this.promise = new Promise(function (e) {
      t = e;
    });
    let n = this;
    (this.promise.then(e => {
      if (!n._listeners) return;
      let t = n._listeners.length;
      for (; t-- > 0;) n._listeners[t](e);
      n._listeners = null;
    }),
      (this.promise.then = e => {
        let t,
          r = new Promise(e => {
            (n.subscribe(e), (t = e));
          }).then(e);
        return (
          (r.cancel = function () {
            n.unsubscribe(t);
          }),
          r
        );
      }),
      e(function (e, r, i) {
        n.reason || ((n.reason = new L(e, r, i)), t(n.reason));
      }));
  }
  throwIfRequested() {
    if (this.reason) throw this.reason;
  }
  subscribe(e) {
    if (this.reason) {
      e(this.reason);
      return;
    }
    this._listeners ? this._listeners.push(e) : (this._listeners = [e]);
  }
  unsubscribe(e) {
    if (!this._listeners) return;
    let t = this._listeners.indexOf(e);
    t !== -1 && this._listeners.splice(t, 1);
  }
  toAbortSignal() {
    let e = new AbortController(),
      t = t => {
        e.abort(t);
      };
    return (this.subscribe(t), (e.signal.unsubscribe = () => this.unsubscribe(t)), e.signal);
  }
  static source() {
    let t;
    return {
      token: new e(function (e) {
        t = e;
      }),
      cancel: t,
    };
  }
};
function on(e) {
  return function (t) {
    return e.apply(null, t);
  };
}
function sn(e) {
  return E.isObject(e) && e.isAxiosError === !0;
}
var cn = {
  Continue: 100,
  SwitchingProtocols: 101,
  Processing: 102,
  EarlyHints: 103,
  Ok: 200,
  Created: 201,
  Accepted: 202,
  NonAuthoritativeInformation: 203,
  NoContent: 204,
  ResetContent: 205,
  PartialContent: 206,
  MultiStatus: 207,
  AlreadyReported: 208,
  ImUsed: 226,
  MultipleChoices: 300,
  MovedPermanently: 301,
  Found: 302,
  SeeOther: 303,
  NotModified: 304,
  UseProxy: 305,
  Unused: 306,
  TemporaryRedirect: 307,
  PermanentRedirect: 308,
  BadRequest: 400,
  Unauthorized: 401,
  PaymentRequired: 402,
  Forbidden: 403,
  NotFound: 404,
  MethodNotAllowed: 405,
  NotAcceptable: 406,
  ProxyAuthenticationRequired: 407,
  RequestTimeout: 408,
  Conflict: 409,
  Gone: 410,
  LengthRequired: 411,
  PreconditionFailed: 412,
  PayloadTooLarge: 413,
  UriTooLong: 414,
  UnsupportedMediaType: 415,
  RangeNotSatisfiable: 416,
  ExpectationFailed: 417,
  ImATeapot: 418,
  MisdirectedRequest: 421,
  UnprocessableEntity: 422,
  Locked: 423,
  FailedDependency: 424,
  TooEarly: 425,
  UpgradeRequired: 426,
  PreconditionRequired: 428,
  TooManyRequests: 429,
  RequestHeaderFieldsTooLarge: 431,
  UnavailableForLegalReasons: 451,
  InternalServerError: 500,
  NotImplemented: 501,
  BadGateway: 502,
  ServiceUnavailable: 503,
  GatewayTimeout: 504,
  HttpVersionNotSupported: 505,
  VariantAlsoNegotiates: 506,
  InsufficientStorage: 507,
  LoopDetected: 508,
  NotExtended: 510,
  NetworkAuthenticationRequired: 511,
  WebServerIsDown: 521,
  ConnectionTimedOut: 522,
  OriginIsUnreachable: 523,
  TimeoutOccurred: 524,
  SslHandshakeFailed: 525,
  InvalidSslCertificate: 526,
};
Object.entries(cn).forEach(([e, t]) => {
  cn[t] = e;
});
function ln(e) {
  let n = new W(e),
    r = t(W.prototype.request, n);
  return (
    E.extend(r, W.prototype, n, { allOwnKeys: !0 }),
    E.extend(r, n, null, { allOwnKeys: !0 }),
    (r.create = function (t) {
      return ln(z(e, t));
    }),
    r
  );
}
var axios = ln(N);
((axios.Axios = W),
  (axios.CanceledError = L),
  (axios.CancelToken = an),
  (axios.isCancel = bt),
  (axios.VERSION = AXIOS_VERSION),
  (axios.toFormData = A),
  (axios.AxiosError = D),
  (axios.Cancel = axios.CanceledError),
  (axios.all = function (e) {
    return Promise.all(e);
  }),
  (axios.spread = on),
  (axios.isAxiosError = sn),
  (axios.mergeConfig = z),
  (axios.AxiosHeaders = I),
  (axios.formToJSON = e => ot(E.isHTMLForm(e) ? new FormData(e) : e)),
  (axios.getAdapter = Qt.getAdapter),
  (axios.HttpStatusCode = cn),
  (axios.default = axios));

const SEARCH_CYRILLIC = /\p{Script=Cyrillic}/u;
const SEARCH_LATIN = /\p{Script=Latin}/u;
const SEARCH_TRANSLITERATION = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i',
  й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '',
  э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ў: 'u', ј: 'j',
  љ: 'lj', њ: 'nj', џ: 'dzh', ђ: 'dj', ћ: 'ch', ѕ: 'dz', ќ: 'k', ѓ: 'g',
};

function romanizeSearchText(text, countryCode = '') {
  const usesH = countryCode === 'BY' || countryCode === 'UA';
  return String(text || '').replace(/\p{Script=Cyrillic}/gu, letter => {
    const lower = letter.toLowerCase();
    const replacement = lower === 'г' && usesH ? 'h' : SEARCH_TRANSLITERATION[lower];
    if (replacement === undefined) return letter;
    return letter !== lower && replacement ? replacement[0].toUpperCase() + replacement.slice(1) : replacement;
  });
}

function formatSearchPlaceName(value, locale, countryCode) {
  const text = String(value || '').trim();
  return ['de', 'en'].includes(Z(locale))
    ? romanizeSearchText(text, String(countryCode || '').toUpperCase())
    : text;
}

function searchCountryName(countryCode, fallback, locale) {
  if (!/^[A-Z]{2}$/.test(countryCode)) return fallback;
  try {
    return new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' }).of(countryCode) || fallback;
  } catch {
    return fallback;
  }
}

function isLatinSearchText(value) {
  return Boolean(value) && SEARCH_LATIN.test(value) && !SEARCH_CYRILLIC.test(value);
}

function searchPlaceVariant(row, locale) {
  const isLatinLocale = locale === 'de' || locale === 'en';
  const countryCode = String(row.countryCode || '').trim().toUpperCase();
  const preferred = field => {
    const values = row.variants.map(value => value[field]).filter(Boolean);
    if (isLatinLocale) return values.find(isLatinSearchText) || formatSearchPlaceName(values[0], locale, countryCode);
    return values[0] || '';
  };
  const name = preferred('name');
  const region = preferred('region');
  const country = searchCountryName(countryCode, preferred('country'), locale);
  const { variants, providerId, ...location } = row;
  const parts = [...new Set([name, region, country].filter(Boolean))];
  return { ...location, name, region, country, countryCode, label: parts.join(', '), query: parts.join(', ') };
}

// Only first-party requests. Browser storage must not retain places or old provider responses.
let memoryReading;
const dn = '/api',
  mn = '/api/weather?forecast_contract=four-day-v3&lookup=places',
  _n = '/api/weather?forecast_contract=four-day-v3&lookup=reverse',
  yn = new Set([`ru`, `uk`, `de`, `en`]),
  bn = `Location not found. Please check your spelling and try again.`,
  xn = /^\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)\s*$/,
  Sn = new Map(),
  X = (e = bn) => {
    let t = Error(e);
    return ((t.code = `LOCATION_NOT_FOUND`), t);
  },
  On = e => e?.code === `LOCATION_NOT_FOUND` || e?.response?.status === 400 || e?.response?.status === 404,
  kn = e => (e?.response ? e.response.status === 429 || e.response.status >= 500 : !0),
  An = ({ name: e = ``, region: t = ``, country: n = `` } = {}) => [e, t || n].filter(Boolean).join(`, `),
  jn = ({ name: e = ``, region: t = ``, country: n = `` } = {}) => [e, t, n].filter(Boolean).join(`, `),
  Z = (e = `en`) => {
    let t = String(e || ``)
      .trim()
      .toLowerCase().split(/[-_]/)[0];
    return yn.has(t) ? t : `en`;
  },
  Q = (...e) => {
    for (let t of e) {
      let e = String(t || ``).trim();
      if (e) return e;
    }
    return ``;
  },
  Mn = ({ latitude: e, longitude: t }, n = `en`) => `${Z(n)}:${Number(e).toFixed(4)},${Number(t).toFixed(4)}`,
  Nn = e => {
    if (typeof e != `string`) throw X();
    let t = e.trim();
    if (!t) throw X();
    return t;
  },
  coordinateNumber = (value, limit) => (typeof value === `number` || typeof value === `string` && value.trim() !== ``) && Number.isFinite(Number(value)) && Math.abs(Number(value)) <= limit ? Number(value) : NaN,
  Pn = e => {
    if (typeof e == `string`) {
      const query = Nn(e);
      Fn(query); // Reject out-of-range coordinate literals before any network request.
      return { query, explicitMeta: null };
    }
    if (e && typeof e == `object`) {
      let t = coordinateNumber(e.latitude, 90),
        n = coordinateNumber(e.longitude, 180);
      if (!Number.isFinite(t) || !Number.isFinite(n)) throw X();
      let r = {
          latitude: t,
          longitude: n,
          name: String(e.name || e.label || ``).trim(),
          region: String(e.region || ``).trim(),
          country: String(e.country || ``).trim(),
           countryCode: Q(e.countryCode, e.country_code).toUpperCase(),
          timezone: String(e.timezone || ``).trim(),
         };
      return { query: `${t},${n}`, explicitMeta: r };
    }
    throw X();
  },
  Fn = e => {
    let t = e.match(xn);
    if (!t) return null;
    const latitude = coordinateNumber(t[1], 90), longitude = coordinateNumber(t[2], 180);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw X();
    return { latitude, longitude };
  },
  In = async () => null,
  Ln = async ({ latitude: e, longitude: t }, n = `en`) => {
    let r = Z(n),
      i = await axios.get(_n, {
        params: { lat: e.toFixed(2), lon: t.toFixed(2), format: `jsonv2`, addressdetails: 1, zoom: 18, 'accept-language': r },
        headers: { Accept: `application/json` },
        timeout: 1e4,
      }),
      a = i.data?.address;
    if (!a) return null;
    let o = Q(
        a.suburb,
        a.neighbourhood,
        a.neighborhood,
        a.quarter,
        a.residential,
        a.hamlet,
        a.borough,
        a.city_district,
        i.data?.name
      ),
      s = Q(a.city, a.town, a.village, a.municipality, a.county, a.state_district, a.state),
      c = Q(a.city_district, a.borough),
      l = o
        ? Q(
            s && s !== o ? s : ``,
            c && c !== o && c !== s ? c : ``,
            a.county && a.county !== o && a.county !== s ? a.county : ``,
            a.state && a.state !== o && a.state !== s ? a.state : ``
          )
        : Q(c, s, a.county, a.state),
      u = o || s || l;
    if (!u) return null;
    return {
      latitude: e,
      longitude: t,
      name: u,
      region: l,
      country: Q(a.country),
      countryCode: String(a.country_code || ``)
        .trim()
        .toUpperCase(),
      timezone: ``,
    };
  },
  $ = async ({ latitude: e, longitude: t }, n = `en`) => {
    let r = Z(n),
      i = Mn({ latitude: e, longitude: t }, r);
    if (Sn.has(i)) return Sn.get(i);
    let a = null;
    try {
      a = await Ln({ latitude: e, longitude: t }, r);
    } catch {
      a = null;
    }
    if (!a)
      try {
        a = await In({ latitude: e, longitude: t }, r);
      } catch {
        a = null;
      }
    let o = a || {
      latitude: e,
      longitude: t,
      name: `${e.toFixed(4)}, ${t.toFixed(4)}`,
      region: ``,
      country: ``,
      countryCode: ``,
      timezone: ``,
    };
    if (a) Sn.set(i, a);
    return o;
  },
  _searchAliasMap = new Map([
    [`гавайи`, `Hawaii, United States`],
    [`гавайи остроа`, `Hawaii, United States`],
    [`гавайи острова`, `Hawaii, United States`],
    [`hawaii islands`, `Hawaii, United States`],
    [`крым`, `Crimea`],
    [`крымский полуостров`, `Crimea`],
    [`сахалин`, `Sakhalin, Russia`],
    [`сахара`, `Sahara`],
    [`sahara`, `Sahara`],
    [`камчатка`, `Kamchatka, Russia`],
    [`сибирь`, `Siberia, Russia`],
    [`байкал`, `Lake Baikal, Russia`],
    [`кавказ`, `Caucasus`],
    [`бавария`, `Bavaria, Germany`],
    [`тироль`, `Tyrol, Austria`],
    [`прованс`, `Provence, France`],
    [`калифорния`, `California, United States`],
    [`флорида`, `Florida, United States`],
    [`тексас`, `Texas, United States`],
    [`аляска`, `Alaska, United States`],
    [`скандинавия`, `Scandinavia`],
    [`бали`, `Bali, Indonesia`],
    [`ибица`, `Ibiza, Spain`],
    [`мальдивы`, `Maldives`],
    [`сейшелы`, `Seychelles`],
    [`гаваї`, `Hawaii, United States`],
    [`гавайи`, `Hawaii, United States`],
    [`крим`, `Crimea`],
    [`сакалін`, `Sakhalin, Russia`],
    [`камчатка`, `Kamchatka, Russia`],
    [`каліфорнія`, `California, United States`],
    [`флорида`, `Florida, United States`],
    [`аляска`, `Alaska, United States`],
    [`hawaii`, `Hawaii, United States`],
    [`crimea`, `Crimea`],
    [`bavaria`, `Bavaria, Germany`],
    [`california`, `California, United States`],
  ]),
  _normSearchKey = e =>
    String(e || ``)
      .trim()
      .toLocaleLowerCase()
      .normalize('NFC')
      .replace(/\s*,\s*/g, ', ')
      .replace(/\s+/g, ` `),
  _dedupeSearchResults = rows => {
    const result = [], byProvider = new Map(), byCoordinate = new Map();
    for (const row of rows) {
      const coordinate = `${String(row.countryCode || '').toUpperCase()}:${row.latitude.toFixed(4)},${row.longitude.toFixed(4)}`;
      const region = _normSearchKey(romanizeSearchText(row.region));
      const nearby = byCoordinate.get(coordinate) || [];
      let group = byProvider.get(row.providerId) || nearby.find(place =>
        place.variants.some(variant => !region || !variant.region ||
          _normSearchKey(romanizeSearchText(variant.region)) === region));
      if (!group) {
        group = { ...row, variants: [] };
        nearby.push(group);
        byCoordinate.set(coordinate, nearby);
        result.push(group);
      }
      if (row.providerId) byProvider.set(row.providerId, group);
      if (!group.timezone && row.timezone) group.timezone = row.timezone;
      if (!group.countryCode && row.countryCode) group.countryCode = row.countryCode;
      group.variants.push(row);
    }
    return result;
  },
  _mapPlace = (e, t) => {
    const latitude = coordinateNumber(e?.latitude, 90), longitude = coordinateNumber(e?.longitude, 180);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return {
      id: `${latitude},${longitude}`,
      providerId: e.id ? `geonames:${e.id}` : '',
      featureType: e.feature_code || '',
      name: e.name || t,
      region: e.admin1 || e.admin2 || ``,
      country: e.country || ``,
      countryCode: e.country_code || ``,
      timezone: e.timezone || ``,
      latitude,
      longitude,
      label: An({ name: e.name || t, region: e.admin1 || e.admin2 || ``, country: e.country || `` }),
      query: jn({
        name: e.name || t,
        region: e.admin1 || e.admin2 || ``,
        country: e.country || ``,
        latitude,
        longitude,
      }),
    };
  },
  _localPlaces = async (query, locale) => {
    const params = { name: query, language: Z(locale) };
    const response = await axios.get(mn, { params, timeout: 8000 });
    return (response.data?.results || []).map(place => _mapPlace(place, query)).filter(Boolean);
  },
  _rankSearchResults = (rows, query, alias, locale) => {
    const queryKey = _normSearchKey(query);
    const [aliasName, aliasCountry] = _normSearchKey(alias).split(', ');
    const rank = (row, place) => {
      const names = [place.name, ...row.variants.map(item => item.name)].map(_normSearchKey);
      const countries = [place.country, ...row.variants.map(item => item.country)].map(_normSearchKey);
      if (aliasName && names.includes(aliasName) && (!aliasCountry || countries.includes(aliasCountry))) {
        return row.variants.some(variant => /^(?:region|desert|state|island|adm[1-4]|rgn)$/i.test(variant.featureType)) ? -1 : 0;
      }
      if (names.includes(queryKey)) return 1;
      if (names.some(name => name.startsWith(queryKey))) return 2;
      if ([place.label, ...row.variants.map(item => item.label)].some(label => _normSearchKey(label).includes(queryKey))) return 3;
      return 4;
    };
    return rows.map(row => {
      const place = searchPlaceVariant(row, locale);
      return { place, rank: rank(row, place) };
    }).sort((left, right) => left.rank - right.rank).map(entry => entry.place);
  },
  Hn = async (e, t = `en`) => {
    if (e.explicitMeta)
      return e.explicitMeta.name
        ? e.explicitMeta
        : $({ latitude: e.explicitMeta.latitude, longitude: e.explicitMeta.longitude }, t);
    let n = Fn(e.query);
    return n ? $(n, t) : (await _localPlaces(e.query, t))[0];
  },
  Un = (e, t, selected = false) =>
    !e?.location || !t
      ? e
      : {
          ...e,
          location: {
            ...e.location,
            name: t.name || e.location.name,
            region: selected ? t.region : t.region || e.location.region,
            country: selected ? t.country : t.country || e.location.country,
            country_code: selected ? t.countryCode : t.countryCode || e.location.country_code,
            lat: t.latitude ?? e.location.lat,
            lon: t.longitude ?? e.location.lon,
            tz_id: e.location.tz_id || e.location.timezone || t.timezone || ``,
          },
        },
  Wn = async (e, t, n = `en`) => {
    if (!e?.location) return e;
    if (t?.explicitMeta?.name) return e;
    let r = Number(e.location.lat),
      i = Number(e.location.lon);
    if (Number.isFinite(r) && Number.isFinite(i)) return Un(e, await $({ latitude: r, longitude: i }, n));
    try {
      return Un(e, await Hn(t, n));
    } catch {
      return e;
    }
  },
  qn = async (e, options = {}) => {
    let t = (await axios.get(`${dn}/weather`, { params: { location: e, lang: Z(options.locale), forecast_contract: `four-day-v3`, ...(options.timezone ? { timezone: options.timezone } : {}) },
      ...(options.forceRefresh ? { headers: { 'Cache-Control': 'no-cache' } } : {}), timeout: 15e3 })).data;
    return t?.rateLimited || t?.serviceUnavailable ? null : t;
  },
  weatherService = {
    formatPlaceName: formatSearchPlaceName,
    getCurrentWeather: async (e, t = {}) => {
      let n = Pn(e),
        r = n.query,
        i = Z(t.locale),
        a = i + ':' + r,
        selected = e => n.explicitMeta?.name ? Un(e, n.explicitMeta, true) : e,
        o = (e, t = !1) => {
          if (!e?.data?.current || !e.data.location || !Array.isArray(e.data.forecast?.forecastday)) return null;
          let n = Date.now(),
            r = Number(e.expiresAt),
            i = Number(e.savedAt);
          if (!Number.isFinite(i) || i > n || !hasCompleteForecast(e.data, i)) return null;
          const data = currentSatelliteFrames(e.data, n);
          // Ask for fresh frames first. Offline, keep the unaffected weather fields.
          if (data !== e.data) return t && n - i < 7200000 ? selected(data) : null;
          if (Number.isFinite(r) && r > n && n - i < WEATHER_REFRESH_INTERVAL_MS &&
            isCurrentWeatherFresh(e.data, n) && hasCompleteForecast(e.data, n))
             return selected({ ...e.data, cached: true, fromCache: true, stale: false, cacheSavedAt: i });
           if (t && Number.isFinite(i) && n - i < 7200000) return selected(e.data);
          return null;
        },
        s = stale => memoryReading?.key === a ? o(memoryReading, stale) : null,
        c = value => {
          if (!isCurrentWeatherFresh(value, Date.now())) throw Error('Current weather timestamp is stale or invalid.');
          const savedAt = Date.now();
          if (!value.stale && hasCompleteForecast(value, savedAt)) {
            memoryReading = { key: a, savedAt, expiresAt: savedAt + WEATHER_REFRESH_INTERVAL_MS, data: value };
          }
          return selected(value);
        },
        l = s(!1),
        u = s(!0),
        d = e => {
          if (u && u.location) {
            let t = Object.assign({}, u, { stale: !0, fromCache: !0 });
            return (
              (t.location = Object.assign({}, u.location, {
                name: u.location.name || n.location?.name || n.query,
                query: u.location.query || r,
              })),
              t
            );
          }
          return null;
        },
        load = async () => {
          const point = Fn(r);
          const query = point ? point.latitude.toFixed(2) + ',' + point.longitude.toFixed(2) : r;
          const response = await qn(query, { ...t, timezone: n.explicitMeta?.timezone || '' });
          if (!response) throw Error('Weather temporarily unavailable');
          return c(await Wn(response, n, i));
        };
      if (l && !t.forceRefresh) return l;
      try {
        return await load();
      } catch (error) {
        const previous = d(error);
        if (previous) return previous;
        throw error;
      }
    },
    forgetLocation: () => { memoryReading = undefined; Sn.clear(); },
    searchLocations: async (e, t = {}) => {
      const query = Nn(e), locale = Z(t.locale), alias = _searchAliasMap.get(_normSearchKey(query));
      const queries = new Map([query, alias].filter(Boolean).map(value => [_normSearchKey(value), value]));
      const rows = [];
      for (const value of queries.values()) {
        rows.push(...await _localPlaces(value, locale));
      }
      return _rankSearchResults(_dedupeSearchResults(rows), query, alias, locale).slice(0, 12);
    },
    getCurrentLocation: () =>
      new Promise((e, t) => {
        if (!navigator.geolocation) {
          t(Error(`Geolocation is not supported by this browser.`));
          return;
        }
        navigator.geolocation.getCurrentPosition(
          t => {
            let { latitude: n, longitude: r } = t.coords;
            e(`${n},${r}`);
          },
          e => {
            t(e);
          },
          { enableHighAccuracy: false, timeout: 1e4, maximumAge: 0 }
        );
      }),
  },
  weatherConditionType = e => {
    let t = e.toLowerCase();
    return t.includes(`sunny`) || t.includes(`clear`)
      ? `sunny`
      : t.includes(`thunder`) || t.includes(`storm`)
        ? `stormy`
        : t.includes(`cloud`) || t.includes(`overcast`)
          ? `cloudy`
          : t.includes(`rain`) || t.includes(`drizzle`)
            ? `rainy`
            : t.includes(`snow`) || t.includes(`blizzard`)
              ? `snowy`
              : t.includes(`fog`) || t.includes(`mist`)
                ? `foggy`
                : `cloudy`;
  },
  isPartlyCloudy = e => {
    if (!e) return !1;
    let t = e.toLowerCase();
    return t.includes(`partly`) || t.includes(`few clouds`) || t.includes(`scattered`) || t.includes(`broken clouds`);
  },
  shouldShowSun = e => {
    if (!e?.current?.condition?.text) return !1;
    let t = e.current.condition.text,
      n = weatherConditionType(t),
      r = isPartlyCloudy(t);
    return n === `sunny`
      ? !0
      : n === `cloudy`
        ? r
        : n === `rainy` || n === `snowy` || n === `stormy` || n === `foggy`
          ? !1
          : r;
  };
export { weatherService as i, isPartlyCloudy as n, shouldShowSun as r, weatherConditionType as t };
