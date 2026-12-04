import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import type { InterfaceSymbolId } from "@/lib/interface-symbols";
import { useEffect, useRef, useState, type ReactNode } from "react";

export function SettingsWorkspace<T extends string>({ sections, initialSection, sectionPrefix, label, children, contentId, onSelectSection }: {
  sections: readonly { id: T; label: string; group: string; icon?: InterfaceSymbolId }[];
  initialSection: T;
  sectionPrefix: string;
  label: string;
  children: ReactNode;
  contentId: string;
  onSelectSection?: (id: T) => boolean;
}) {
  const [active, setActive] = useState(initialSection);
  const navigation = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const target = (id: T) => document.getElementById(sectionPrefix + id);

  // Window scrolling is shared with the teacher shell. Measure sticky offsets
  // instead of assuming the desktop header height also applies on mobile.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      const nav = navigation.current;
      if (!nav || !content.current) return;
      const topbar = document.querySelector<HTMLElement>(".app-topbar");
      const top = topbar && getComputedStyle(topbar).position === "sticky"
        ? topbar.getBoundingClientRect().height : 0;
      const mobile = window.matchMedia("(max-width: 980px)").matches;
      const offset = top + (mobile ? nav.getBoundingClientRect().height : 0) + 16;
      nav.style.setProperty("--settings-nav-top", top + "px");
      content.current.style.setProperty("--settings-scroll-offset", offset + "px");
      const mounted = sections.filter(section => document.getElementById(sectionPrefix + section.id))
        .sort((a, b) => document.getElementById(sectionPrefix + a.id)!.getBoundingClientRect().top - document.getElementById(sectionPrefix + b.id)!.getBoundingClientRect().top);
      let current = mounted[0]?.id ?? initialSection;
      for (const section of mounted) {
        const element = document.getElementById(sectionPrefix + section.id);
        if (element && element.getBoundingClientRect().top <= offset + 8) current = section.id;
      }
      const scroller = document.scrollingElement;
      if (scroller && scroller.scrollTop > 0 && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 3) {
        current = mounted[mounted.length - 1]?.id ?? initialSection;
      }
      setActive(current);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    const observer = new ResizeObserver(schedule);
    if (content.current) observer.observe(content.current);
    if (navigation.current) observer.observe(navigation.current);
    const header = document.querySelector(".app-topbar");
    if (header) observer.observe(header);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
    const first = content.current?.firstElementChild?.id;
    if (sectionPrefix + initialSection !== first) {
      document.getElementById(sectionPrefix + initialSection)?.scrollIntoView({ block: "start", behavior: "instant" });
    } else {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [sections, sectionPrefix, initialSection]);

  useEffect(() => {
    const nav = navigation.current;
    const item = nav?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!nav || !item || !window.matchMedia("(max-width: 980px)").matches) return;
    const bounds = nav.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    if (rect.left < bounds.left) nav.scrollLeft -= bounds.left - rect.left + 8;
    else if (rect.right > bounds.right) nav.scrollLeft += rect.right - bounds.right + 8;
  }, [active]);

  function select(id: T) {
    if (onSelectSection?.(id)) return;
    target(id)?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  return (
    <div className="classroom-settings-grid">
      <nav ref={navigation} className="classroom-settings-navigation" aria-label={label}>
        {[...new Set(sections.map(section => section.group))].map(group => (
          <div className="classroom-settings-navigation-group" key={group}>
            <span className="classroom-settings-navigation-label">{group}</span>
            {sections.filter(section => section.group === group).map(section => (
              <button key={section.id} type="button" aria-controls={onSelectSection ? contentId : sectionPrefix + section.id}
                className={active === section.id ? "classroom-settings-navigation-link active" : "classroom-settings-navigation-link"}
                aria-current={active === section.id ? "location" : undefined}
                onClick={() => select(section.id)}>{section.icon && <InterfaceSymbol icon={section.icon} size={18} />}<span>{section.label}</span></button>
            ))}
          </div>
        ))}
      </nav>
      <div ref={content} className="classroom-settings-main" id={contentId}>{children}</div>
    </div>
  );
}
