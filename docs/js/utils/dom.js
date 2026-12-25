/**
 * dom.js - Safe DOM manipulation utilities
 * coOCR/HTR Application
 *
 * Provides null-safe DOM selection and manipulation helpers
 * to reduce boilerplate and prevent null pointer errors.
 */

/**
 * Safely select a single element by ID
 * @template {HTMLElement} [T=HTMLElement]
 * @param {string} id - Element ID (without #)
 * @param {new () => T} [type]
 * @returns {T|null}
 */
export function getById(id, type) {
    const element = document.getElementById(id);
    if (type && !(element instanceof type)) return null;
    return /** @type {T|null} */ (element);
}

/**
 * Safely select a single element by CSS selector
 * @param {string} selector - CSS selector
 * @param {ParentNode} [parent=document] - Parent element to search within
 * @returns {Element|null}
 */
export function select(selector, parent = document) {
    return parent.querySelector(selector);
}

/**
 * Select all elements matching a CSS selector
 * @param {string} selector - CSS selector
 * @param {ParentNode} [parent=document] - Parent element to search within
 * @returns {NodeListOf<Element>}
 */
export function selectAll(selector, parent = document) {
    return parent.querySelectorAll(selector);
}

/** @param {HTMLElement|string} elementOrId */
function resolveElement(elementOrId) {
    return typeof elementOrId === 'string' ? getById(elementOrId) : elementOrId;
}

/**
 * Show element (remove hidden attribute)
 * @param {HTMLElement|string} elementOrId - Element or element ID
 */
export function show(elementOrId) {
    const el = resolveElement(elementOrId);
    if (el) el.hidden = false;
}

/**
 * Hide element (add hidden attribute)
 * @param {HTMLElement|string} elementOrId - Element or element ID
 */
export function hide(elementOrId) {
    const el = resolveElement(elementOrId);
    if (el) el.hidden = true;
}

/**
 * Add CSS class to element
 * @param {HTMLElement|string} elementOrId - Element or element ID
 * @param {...string} classNames - Classes to add
 */
export function addClass(elementOrId, ...classNames) {
    const el = resolveElement(elementOrId);

    if (el) {
        el.classList.add(...classNames);
    }
}

/**
 * Remove CSS class from element
 * @param {HTMLElement|string} elementOrId - Element or element ID
 * @param {...string} classNames - Classes to remove
 */
export function removeClass(elementOrId, ...classNames) {
    const el = resolveElement(elementOrId);

    if (el) {
        el.classList.remove(...classNames);
    }
}

/**
 * Set text content of element safely
 * @param {HTMLElement|string} elementOrId - Element or element ID
 * @param {string} text - Text content to set
 */
export function setText(elementOrId, text) {
    const el = resolveElement(elementOrId);

    if (el) {
        el.textContent = text;
    }
}

/**
 * Set innerHTML of element.
 * IMPORTANT: Callers must escape user/LLM-provided strings with escapeHtml()
 * before embedding them in the html parameter.
 * @param {HTMLElement|string} elementOrId - Element or element ID
 * @param {string} html - HTML content to set (must be pre-sanitized)
 */
export function setHTML(elementOrId, html) {
    const el = resolveElement(elementOrId);

    if (el) {
        el.innerHTML = html;
    }
}

/**
 * Set element disabled state
 * @param {HTMLElement|string} elementOrId - Element or element ID
 * @param {boolean} disabled - Whether element should be disabled
 */
export function setDisabled(elementOrId, disabled) {
    const el = resolveElement(elementOrId);

    if (el && 'disabled' in el) {
        el.disabled = disabled;
    }
}
