// Behavior tests for the native-activation DOM helpers — 261216-qdt.
// `isNestedControlTarget` marks events that belong to a control NESTED inside
// an item (never commit the row); `isNativeEnterActivation` /
// `leaveEnterToBrowser` decide when Enter is left to the browser (its native
// click is the single commit). Copied docblock style from focusGuard.test.ts.
// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { isNativeEnterActivation, isNestedControlTarget, leaveEnterToBrowser } from '../nativeActivation.js';

function mount(html: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.body.appendChild(host);
  return host;
}

afterEach(() => {
  document.body.innerHTML = '';
});

const enter = (target: EventTarget | null) => ({ key: 'Enter', target });

describe('isNativeEnterActivation', () => {
  it('true: Enter on a button that is itself the item', () => {
    const host = mount('<div><button data-rozie-keynav-item="0" id="t">a</button></div>');
    expect(isNativeEnterActivation(enter(host.querySelector('#t')))).toBe(true);
  });

  it('false: Enter on a button NESTED inside an item (the nested-control rule owns it)', () => {
    const host = mount('<div><li data-rozie-keynav-item="0"><button id="t">a</button></li></div>');
    expect(isNativeEnterActivation(enter(host.querySelector('#t')))).toBe(false);
  });

  it('true: Enter on an a[href] item', () => {
    const host = mount('<div><a href="#x" data-rozie-keynav-item="0" id="t">a</a></div>');
    expect(isNativeEnterActivation(enter(host.querySelector('#t')))).toBe(true);
  });

  it('false: an <a> without href', () => {
    const host = mount('<div><a data-rozie-keynav-item="0" id="t">a</a></div>');
    expect(isNativeEnterActivation(enter(host.querySelector('#t')))).toBe(false);
  });

  it('false: a disabled button', () => {
    const host = mount('<div><button disabled data-rozie-keynav-item="0" id="t">a</button></div>');
    expect(isNativeEnterActivation(enter(host.querySelector('#t')))).toBe(false);
  });

  it('false: a div[tabindex] item', () => {
    const host = mount('<div><div tabindex="0" data-rozie-keynav-item="0" id="t">a</div></div>');
    expect(isNativeEnterActivation(enter(host.querySelector('#t')))).toBe(false);
  });

  it('false: input[type=checkbox] inside an item (Enter never clicks it)', () => {
    const host = mount('<div><div data-rozie-keynav-item="0"><input type="checkbox" id="t"></div></div>');
    expect(isNativeEnterActivation(enter(host.querySelector('#t')))).toBe(false);
  });

  it('false: a button outside any item', () => {
    const host = mount('<div><button id="t">a</button><div data-rozie-keynav-item="0">x</div></div>');
    expect(isNativeEnterActivation(enter(host.querySelector('#t')))).toBe(false);
  });

  it('false: Space on a button item (only Enter is native-handled here)', () => {
    const host = mount('<div><button data-rozie-keynav-item="0" id="t">a</button></div>');
    expect(isNativeEnterActivation({ key: ' ', target: host.querySelector('#t') })).toBe(false);
  });

  it('false: a null target', () => {
    expect(isNativeEnterActivation(enter(null))).toBe(false);
  });
});

describe('isNestedControlTarget', () => {
  it('true: a button nested in an item, and a child element inside that button', () => {
    const host = mount('<div data-rozie-keynav-item="0"><button id="b"><span id="t">x</span></button></div>');
    expect(isNestedControlTarget(host.querySelector('#b'))).toBe(true);
    expect(isNestedControlTarget(host.querySelector('#t'))).toBe(true);
  });

  it('true: a[href], input, select, textarea, summary, contenteditable nested in an item', () => {
    const host = mount(
      '<div data-rozie-keynav-item="0">' +
        '<a href="#x" id="a">a</a><input id="i"><select id="s"></select><textarea id="ta"></textarea>' +
        '<details><summary id="su">s</summary></details><span contenteditable="true" id="ce">e</span>' +
        '</div>',
    );
    for (const id of ['a', 'i', 's', 'ta', 'su', 'ce']) {
      expect(isNestedControlTarget(host.querySelector('#' + id)), id).toBe(true);
    }
  });

  it('false: the item element itself, even when it is a native button or a[href]', () => {
    const host = mount(
      '<div><button data-rozie-keynav-item="0" id="b"><span id="s">x</span></button>' +
        '<a href="#x" data-rozie-keynav-item="1" id="a">a</a></div>',
    );
    expect(isNestedControlTarget(host.querySelector('#b'))).toBe(false);
    expect(isNestedControlTarget(host.querySelector('#s'))).toBe(false);
    expect(isNestedControlTarget(host.querySelector('#a'))).toBe(false);
  });

  it('false: plain content, a label, a contenteditable="false" span, and an <a> without href', () => {
    const host = mount(
      '<div data-rozie-keynav-item="0"><span id="p">p</span><label id="l">l</label>' +
        '<span contenteditable="false" id="ce">c</span><a id="a">a</a></div>',
    );
    for (const id of ['p', 'l', 'ce', 'a']) {
      expect(isNestedControlTarget(host.querySelector('#' + id)), id).toBe(false);
    }
  });

  it('false: a control that is not inside any item, and a null target', () => {
    const host = mount('<div><button id="t">a</button><div data-rozie-keynav-item="0">x</div></div>');
    expect(isNestedControlTarget(host.querySelector('#t'))).toBe(false);
    expect(isNestedControlTarget(null)).toBe(false);
  });

  it('false: an item that sits INSIDE a control (the control is not nested in the item)', () => {
    const host = mount('<a href="#x" id="a"><div data-rozie-keynav-item="0" id="t">x</div></a>');
    expect(isNestedControlTarget(host.querySelector('#t'))).toBe(false);
  });

  it('a label wrapping a checkbox: label text is not nested, the checkbox is', () => {
    const host = mount(
      '<div data-rozie-keynav-item="0"><label><input type="checkbox" id="c"><span id="t">text</span></label></div>',
    );
    expect(isNestedControlTarget(host.querySelector('#t'))).toBe(false);
    expect(isNestedControlTarget(host.querySelector('#c'))).toBe(true);
  });
});

describe('leaveEnterToBrowser', () => {
  const ev = (target: EventTarget | null, defaultPrevented = false) => ({
    key: 'Enter',
    target,
    defaultPrevented,
  });

  it('true: Enter on a native button item whose own keydown did NOT cancel it', () => {
    const host = mount('<div><button data-rozie-keynav-item="0" id="t">a</button></div>');
    expect(leaveEnterToBrowser(ev(host.querySelector('#t')))).toBe(true);
  });

  it('false: Enter on a native item whose own keydown handler called preventDefault (F2)', () => {
    const host = mount('<div><button data-rozie-keynav-item="0" id="t">a</button></div>');
    expect(leaveEnterToBrowser(ev(host.querySelector('#t'), true))).toBe(false);
  });

  it('true: Enter on a nested control, whatever defaultPrevented says (F3)', () => {
    const host = mount('<div><li data-rozie-keynav-item="0"><button id="t">x</button></li></div>');
    expect(leaveEnterToBrowser(ev(host.querySelector('#t'), false))).toBe(true);
    expect(leaveEnterToBrowser(ev(host.querySelector('#t'), true))).toBe(true);
  });

  it('false: a div item, a checkbox-free non-native target, a non-Enter key, a null target', () => {
    const host = mount('<div><div tabindex="0" data-rozie-keynav-item="0" id="t">a</div></div>');
    expect(leaveEnterToBrowser(ev(host.querySelector('#t')))).toBe(false);
    expect(leaveEnterToBrowser({ key: ' ', target: host.querySelector('#t'), defaultPrevented: false })).toBe(false);
    expect(leaveEnterToBrowser(ev(null))).toBe(false);
  });

  it('a missing defaultPrevented is treated as not prevented', () => {
    const host = mount('<div><button data-rozie-keynav-item="0" id="t">a</button></div>');
    expect(leaveEnterToBrowser({ key: 'Enter', target: host.querySelector('#t') })).toBe(true);
  });
});
