// Behavior tests for the native-activation DOM helpers — 261216-qdt.
// `isNativeEnterActivation` decides when Enter is left to the browser (its
// native click is the single commit); `isLabelForwardingClick` decides when a
// click on label text is skipped because the browser forwards a second click
// to the labelled control. Copied docblock style from focusGuard.test.ts.
// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { isLabelForwardingClick, isNativeEnterActivation } from '../nativeActivation.js';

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

  it('true: Enter on a button inside an item', () => {
    const host = mount('<div><li data-rozie-keynav-item="0"><button id="t">a</button></li></div>');
    expect(isNativeEnterActivation(enter(host.querySelector('#t')))).toBe(true);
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

describe('isLabelForwardingClick', () => {
  it('true: a span inside a label that wraps a checkbox, all inside one item', () => {
    const host = mount(
      '<div data-rozie-keynav-item="0"><label><input type="checkbox"><span id="t">text</span></label></div>',
    );
    expect(isLabelForwardingClick(host.querySelector('#t'))).toBe(true);
  });

  it('true: a label[for] whose control lives in the same item', () => {
    const host = mount(
      '<div data-rozie-keynav-item="0"><input type="checkbox" id="c"><label for="c"><span id="t">text</span></label></div>',
    );
    expect(isLabelForwardingClick(host.querySelector('#t'))).toBe(true);
  });

  it('false: the checkbox itself as target', () => {
    const host = mount(
      '<div data-rozie-keynav-item="0"><label><input type="checkbox" id="t"><span>text</span></label></div>',
    );
    expect(isLabelForwardingClick(host.querySelector('#t'))).toBe(false);
  });

  it('false: a disabled control', () => {
    const host = mount(
      '<div data-rozie-keynav-item="0"><label><input type="checkbox" disabled><span id="t">text</span></label></div>',
    );
    expect(isLabelForwardingClick(host.querySelector('#t'))).toBe(false);
  });

  it('false: a label with no control', () => {
    const host = mount('<div data-rozie-keynav-item="0"><label><span id="t">text</span></label></div>');
    expect(isLabelForwardingClick(host.querySelector('#t'))).toBe(false);
  });

  it('false: a label whose for points to a control outside the item', () => {
    const host = mount(
      '<input type="checkbox" id="c"><div data-rozie-keynav-item="0"><label for="c"><span id="t">text</span></label></div>',
    );
    expect(isLabelForwardingClick(host.querySelector('#t'))).toBe(false);
  });

  it('false: a button inside the label that is not its control', () => {
    const host = mount(
      '<div data-rozie-keynav-item="0"><label><input type="checkbox"><button type="button" id="t">go</button></label></div>',
    );
    expect(isLabelForwardingClick(host.querySelector('#t'))).toBe(false);
  });

  it('false: a target outside any label, and a null target', () => {
    const host = mount('<div data-rozie-keynav-item="0"><span id="t">text</span></div>');
    expect(isLabelForwardingClick(host.querySelector('#t'))).toBe(false);
    expect(isLabelForwardingClick(null)).toBe(false);
  });
});
