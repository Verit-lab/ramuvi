import { expect, test } from "./fixtures";

// Presentation-only test: synthetic teacher and classroom responses, no real session or backend.
test.use({ serviceWorkers: "block" });
test("MOB07: compact top tabs preserve five destinations and content flow", async ({ page }) => {
  const classroom = { id: "11111111-1111-4111-8111-111111111111", name: "Aprendizagem Profissional em Serviços de Vigilância", code: "TEST01", active: true, themeColor: "teal", themeIcon: "security", studentStudyAccessEnabled: true, createdAt: "2026-11-01T00:00:00Z" };
  await page.route("**/api/auth/session", route => route.fulfill({ json: { username: "Professor de teste", role: "TEACHER" } }));
  await page.route("**/api/teacher/capabilities", route => route.fulfill({ json: { classroomHub: false, librarySharing: false, interactive: false } }));
  await page.route("**/api/dashboard/bootstrap", route => route.fulfill({ json: { classrooms: [classroom], students: [], enrollments: [], sessions: [], sessionParticipants: [], scoreEvents: [], activities: [] } }));
  await page.route("**/api/student-account-invitations/capabilities", route => route.fulfill({ json: { classroomJoinLinksEnabled: false } }));
  await page.route("**/api/integrations/classrooms/*/summary", route => route.fulfill({ json: { integrations: [] } }));
  await page.route("**/api/journeys?**", route => route.fulfill({ json: [] }));
  await page.route("**/api/integrations/connections", route => route.fulfill({ json: [] }));
  await page.goto("/teach?tela=turma&turma=" + classroom.id);
  const nav = page.getByRole("navigation", { name: "Navegação da turma" });
  await expect(nav).toBeVisible();
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
  for (const width of [320, 390, 430, 768, 1023, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
      const geometry = await nav.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const header = document.querySelector(".contextual-topbar")!.getBoundingClientRect();
        const content = el.nextElementSibling!.getBoundingClientRect();
        return { position: getComputedStyle(el).position, top: rect.top, bottom: rect.bottom, headerBottom: header.bottom, contentTop: content.top, overflow: document.documentElement.scrollWidth-innerWidth, items: [...el.querySelectorAll("button")].map(btn => { const b = btn.getBoundingClientRect(); return { text: btn.querySelector("strong")?.textContent, width: b.width, height: b.height, left: b.left, right: b.right }; }) };
      });
      expect(geometry.position).not.toBe("fixed");
      expect(geometry.top).toBeGreaterThanOrEqual(geometry.headerBottom - 1);
      expect(geometry.bottom).toBeLessThanOrEqual(geometry.contentTop + 1);
      expect(geometry.overflow, width + " " + theme).toBeLessThanOrEqual(1);
      expect(geometry.items.map(item=>item.text)).toEqual(["Início", "Jornadas", "Atividades", "Alunos", "Arena"]);
      for (const item of geometry.items) {
        expect(item.height).toBeGreaterThanOrEqual(44);
        expect(item.width).toBeGreaterThanOrEqual(44);
        expect(item.left).toBeGreaterThanOrEqual(-1);
        expect(item.right).toBeLessThanOrEqual(width+1);
      }
    }
  }
  await page.setViewportSize({width:390,height:844});
  await nav.getByRole("tab", {name:/Jornadas/}).click();
  await expect(nav.getByRole("tab", {name:/Jornadas/})).toHaveAttribute("aria-selected","true");
  await expect(page).toHaveURL(/aba=jornadas/);
  await nav.getByRole("tab", {name:/Início/}).click();
  await expect(page.getByTestId("classroom-home-hero")).toBeVisible();
  const profile = page.getByRole("button", {name:"Abrir menu do professor"});
  await profile.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  for (const item of await menu.getByRole("menuitem").all()) {
    expect(await item.evaluate(el => { const r=el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); })).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(profile).toBeFocused();
});
