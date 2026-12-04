import {gsap} from "gsap";

const ease = "power2.out";
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
let scrollTrigger;

function feedback(button) {
  let hovering = false;
  let pressed = false;
  const abort = new AbortController();
  const listen = (type, fn) => button.addEventListener(type, fn, {signal: abort.signal});
  function apply() {
    gsap.to(button, {
      y: hovering && !pressed ? -1.5 : 0,
      scale: pressed ? 0.97 : 1,
      duration: pressed ? 0.12 : 0.22,
      ease,
      overwrite: "auto",
    });
  }
  listen("pointerenter", (event) => {
    hovering = event.pointerType === "mouse" && !button.disabled;
    if (hovering) apply();
  });
  listen("pointerdown", (event) => {
    if (button.disabled || event.button !== 0) return;
    pressed = true;
    apply();
  });
  listen("pointerup", () => { pressed = false; apply(); });
  listen("pointercancel", () => { pressed = false; hovering = false; apply(); });
  listen("pointerleave", () => { hovering = false; pressed = false; apply(); });
  return () => {
    abort.abort();
    gsap.killTweensOf(button);
    gsap.set(button, {clearProps: "transform"});
  };
}

export function startVisualMotion() {
  const media = gsap.matchMedia();
  media.add("(prefers-reduced-motion: no-preference)", () => {
    if (document.querySelector(".intro").getBoundingClientRect().bottom > 0) {
      gsap.timeline({defaults: {ease, clearProps: "transform,opacity"}})
        .from(".edition", {y: 8, opacity: 0.25, duration: 0.46})
        .from(".title-line", {y: 22, opacity: 0.12, duration: 0.68, stagger: 0.11}, 0.10)
        .from(".intro-copy, .intro-actions", {y: 10, opacity: 0.22, duration: 0.50, stagger: 0.09}, 0.39);
    }
    const removeFeedback = [...document.querySelectorAll("button")].map(feedback);
    return () => removeFeedback.forEach((remove) => remove());
  });

  return import("gsap/ScrollTrigger.js").then(({ScrollTrigger}) => {
    gsap.registerPlugin(ScrollTrigger);
    scrollTrigger = ScrollTrigger;
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const reveal = (trigger, targets, stagger = 0) => {
        if (document.querySelector(trigger).getBoundingClientRect().bottom < 0) return;
        gsap.from(targets, {
          y: 18, opacity: 0.16, stagger, duration: 0.58, ease, clearProps: "transform,opacity",
          scrollTrigger: {trigger, start: "top 91%", once: true},
        });
      };
      reveal(".internals .section-heading", ".internals .section-heading > *", 0.08);
      reveal(".internal-layout", ".internal-image, .part-list > div", 0.06);
      reveal(".film .section-heading", ".film .section-heading > *", 0.08);
      reveal(".film-player", ".film-player");
      reveal(".footer", ".footer");

      const glow = gsap.to(".stage-glow", {
        opacity: 0.95, xPercent: 2, yPercent: -2, duration: 4.8,
        ease: "sine.inOut", repeat: -1, yoyo: true, paused: true,
      });
      const scan = gsap.timeline({repeat: -1, repeatDelay: 4.4, paused: true})
        .set(".stage-scan", {opacity: 0, yPercent: -57})
        .to(".stage-scan", {yPercent: 57, duration: 2.45, ease: "sine.inOut"}, 0)
        .to(".stage-scan", {opacity: 0.58, duration: 0.5, ease}, 0.20)
        .to(".stage-scan", {opacity: 0, duration: 0.55, ease: "sine.in"}, 1.70);
      const sync = (visible) => {
        glow.paused(!visible);
        scan.paused(!visible);
      };
      const trigger = ScrollTrigger.create({
        trigger: ".viewer", start: "top bottom", end: "bottom top",
        onToggle: ({isActive}) => sync(isActive),
      });
      sync(trigger.isActive);
    });
  });
}

export function revealCanvas(canvas) {
  if (reduced.matches) return;
  function settle() {
    gsap.killTweensOf(canvas);
    gsap.set(canvas, {clearProps: "transform,opacity"});
    canvas.removeEventListener("pointerdown", settle, true);
  }
  canvas.addEventListener("pointerdown", settle, {once: true, capture: true});
  gsap.fromTo(canvas, {opacity: 0.18, y: 10}, {
    opacity: 1, y: 0, duration: 0.78, ease, onComplete: settle,
  });
}

export function createPartCardMotion(card) {
  const body = card.querySelector(".selected-part-body");
  const reflow = () => scrollTrigger?.refresh(true);
  const reset = () => gsap.set([card, body], {clearProps: "height,opacity,transform"});
  return {
    show() {
      gsap.killTweensOf([card, body]);
      const wasHidden = card.hidden;
      card.hidden = false;
      if (reduced.matches) {
        reset();
        reflow();
        return;
      }
      if (wasHidden) gsap.set(card, {height: 0, opacity: 0});
      gsap.to(card, {height: "auto", opacity: 1, duration: 0.32, ease, onComplete: () => {
        gsap.set(card, {clearProps: "height,opacity"});
        reflow();
      }});
      gsap.fromTo(body, {y: 5, opacity: 0.48}, {y: 0, opacity: 1, duration: 0.28, ease, clearProps: "transform,opacity"});
    },
    hide() {
      gsap.killTweensOf([card, body]);
      if (card.hidden) return;
      const finish = () => { card.hidden = true; reset(); reflow(); };
      if (reduced.matches) finish();
      else gsap.to(card, {height: 0, opacity: 0, duration: 0.23, ease: "power1.inOut", onComplete: finish});
    },
  };
}
