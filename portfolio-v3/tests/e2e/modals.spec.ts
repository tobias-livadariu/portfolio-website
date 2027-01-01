import { expect, test, type Page } from "@playwright/test";

async function waitForStartupReveal(page: Page) {
  await expect(
    page.locator('.bg-transition-overlay[data-startup="true"]'),
  ).toHaveCount(0, { timeout: 15_000 });
}

async function wheelGesture(page: Page) {
  for (let index = 0; index < 7; index += 1) {
    await page.mouse.wheel(0, 96);
    await page.waitForTimeout(40);
  }
}

async function readModalAsciiRowGeometry(page: Page) {
  return page.evaluate(() => {
    const readGroups = (containerSelector: string, rowSelector: string) => {
      return Array.from(document.querySelectorAll(containerSelector))
        .filter((el) => el.getClientRects().length > 0)
        .map((container) => {
          const rows = Array.from(container.querySelectorAll(rowSelector));
          const lineHeight = Number.parseFloat(
            getComputedStyle(container).lineHeight,
          );

          return {
            containerHeight: container.getBoundingClientRect().height,
            lineHeight,
            rowDisplays: rows.map((row) => getComputedStyle(row).display),
            rowHeights: rows.map((row) => row.getBoundingClientRect().height),
            rowCount: rows.length,
          };
        });
    };

    return {
      brackets: readGroups(
        ".modal-contact-note-bracket",
        ".modal-contact-note-bracket-line",
      ),
      dividers: Array.from(
        document.querySelectorAll(".modal-ascii-divider"),
      ).map((divider) => {
        const unit = divider.querySelector(".modal-ascii-divider-unit");
        const rows = unit
          ? Array.from(unit.querySelectorAll(".modal-ascii-divider-line"))
          : [];
        const lineHeight = unit
          ? Number.parseFloat(getComputedStyle(unit).lineHeight)
          : 0;

        return {
          containerHeight: unit?.getBoundingClientRect().height ?? 0,
          lineHeight,
          rowDisplays: rows.map((row) => getComputedStyle(row).display),
          rowHeights: rows.map((row) => row.getBoundingClientRect().height),
          rowCount: rows.length,
        };
      }),
      titles: readGroups(".modal-ascii-title-piece", ".modal-ascii-title-line"),
    };
  });
}

function expectExplicitAsciiRows(
  groups: Awaited<ReturnType<typeof readModalAsciiRowGeometry>>[keyof Awaited<
    ReturnType<typeof readModalAsciiRowGeometry>
  >],
  expectedCounts: number[],
) {
  expect(groups.map(({ rowCount }) => rowCount)).toEqual(expectedCounts);

  for (const group of groups) {
    expect(group.rowDisplays.every((display) => display === "block")).toBe(
      true,
    );
    expect(group.lineHeight).toBeGreaterThan(0);
    expect(group.containerHeight).toBeCloseTo(
      group.rowHeights.reduce((sum, height) => sum + height, 0),
      2,
    );

    for (const rowHeight of group.rowHeights) {
      expect(rowHeight).toBeGreaterThan(0);
      expect(
        Math.abs(rowHeight - group.lineHeight) / group.lineHeight,
      ).toBeLessThan(0.02);
    }
  }
}

test("modal ASCII decorations preserve explicit rows across responsive widths", async ({
  page,
}) => {
  await page.goto("/");
  await waitForStartupReveal(page);
  await page.evaluate(() =>
    document.fonts.load('400 16px "Iosevka Term Web"', "05irsXAMH#9B&@"),
  );

  for (const viewport of [
    { height: 720, width: 320 },
    { height: 844, width: 390 },
    { height: 900, width: 1440 },
  ]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => {
      window.dispatchEvent(new Event("resize"));
      window.dispatchEvent(new Event("orientationchange"));
    });

    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    const geometry = await readModalAsciiRowGeometry(page);

    const headers = await page
      .locator(".modal-section-title-row")
      .evaluateAll((rows) =>
        rows.map((row) => {
          const [left, title, right] = Array.from(row.children, (el) =>
            el.getBoundingClientRect(),
          );
          const bounds = row.getBoundingClientRect();
          return (
            left.width > 0 &&
            right.width > 0 &&
            left.left >= bounds.left - 1 &&
            left.right <= title.left &&
            right.left >= title.right &&
            right.right <= bounds.right + 1 &&
            Math.abs(title.left + title.right - bounds.left - bounds.right) < 2
          );
        }),
      );
    expect(headers).toEqual([true, true, true, true]);

    const borders = await page
      .locator(".modal-section-header .modal-ascii-divider")
      .evaluateAll((dividers) =>
        dividers.map((divider) => {
          const title =
            divider.parentElement!.querySelector(".modal-ascii-title")!;
          const face = Array.from(title.children).find(
            (el) => el.getClientRects().length,
          )!;
          const palette = new Set(face.textContent);
          const cell = getComputedStyle(face).fontSize;
          const planets = divider.parentElement!.querySelectorAll(
            ".modal-header-sprite",
          );
          const units = [
            ...divider.querySelectorAll(".modal-ascii-divider-unit"),
          ];
          const accent = getComputedStyle(title).color;
          return {
            count: units.length,
            sameGrid:
              [...planets, units[0], face.firstElementChild!].every(
                (el) => getComputedStyle(el).fontSize === cell,
              ) &&
              getComputedStyle(face.firstElementChild!, "::after").fontSize ===
                cell,
            fits: divider.scrollWidth <= divider.clientWidth,
            matchesTitle: Array.from(units[0].textContent ?? "").every(
              (g) => g === " " || palette.has(g),
            ),
            highlighted: units.flatMap((unit, i) =>
              getComputedStyle(unit).color === accent ? [i] : [],
            ),
          };
        }),
      );
    const count = borders[0].count;
    expect(count).toBeGreaterThanOrEqual(6);
    expect(count % 2).toBe(0);
    expect(borders).toEqual(
      Array(8).fill({
        count,
        sameGrid: true,
        fits: true,
        matchesTitle: true,
        highlighted: [0, count / 2 - 1, count / 2, count - 1],
      }),
    );

    expectExplicitAsciiRows(geometry.titles, [
      14,
      14,
      viewport.width < 740 ? 18 : 14,
      14,
    ]);
    const motifs = await page
      .locator(
        ".modal-section-header .modal-ascii-divider:first-child .modal-ascii-divider-unit:first-child",
      )
      .allTextContents();
    expect(new Set(motifs).size).toBe(4);
    expectExplicitAsciiRows(geometry.dividers, Array(10).fill(3));
    expectExplicitAsciiRows(geometry.brackets, [9, 9]);
  }
});

test("projected glyphs leave solid title cells clear", async ({ page }) => {
  await page.goto("/");
  const lines = page.locator(".modal-ascii-title-line");
  await expect(lines.first()).toBeAttached();
  const results = await lines.evaluateAll((rows) => {
    let cells = 0;
    let collisions = 0;
    for (const row of rows) {
      const depth = row.getAttribute("data-depth") ?? "";
      for (let x = 0; x < depth.length; x++) {
        if (depth[x] === " ") continue;
        cells++;
        if (row.textContent?.[x]?.trim()) collisions++;
      }
    }
    return { cells, collisions };
  });
  expect(results.cells).toBeGreaterThan(0);
  expect(results.collisions).toBe(0);
});

test("one wheel stream survives the closed-to-open modal handoff", async ({
  browserName,
  page,
}) => {
  test.skip(
    browserName !== "chromium",
    "The uninterrupted wheel stream uses Chromium's CDP input transaction API.",
  );
  test.setTimeout(30_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await waitForStartupReveal(page);
  const canvas = page.locator(".portfolio-canvas-layer canvas");
  const scrollRoot = page.locator(".modal-scroll-root");
  await expect(canvas).toBeVisible();
  await expect(scrollRoot).toHaveJSProperty("scrollTop", 0);

  const client = await page.context().newCDPSession(page);
  const pendingWheelEvents: Array<Promise<unknown>> = [];

  await client.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: 900,
    y: 140,
  });

  /* Queue a single OS-like transaction independently of page responsiveness.
     Every target it can cross—the canvas, backdrop, and modal content—now
     belongs to the same native scroll container. */
  for (let index = 0; index < 12; index += 1) {
    pendingWheelEvents.push(
      client.send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        deltaX: 0,
        deltaY: 96,
        x: 900,
        y: 140,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 8));
  }

  await Promise.all(pendingWheelEvents);
  await expect
    .poll(() => scrollRoot.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(1_000);
  await expect(page.locator(".modal-layer")).toHaveClass(/modal-layer-open/);
  await expect(canvas).toBeVisible();
  await expect(page.locator('.modal-panel[data-active="true"]')).toContainText(
    "File: about.modal",
  );
});

test("modal document opens from scroll and supports section navigation", async ({
  page,
}) => {
  test.setTimeout(70_000);
  await page.setViewportSize({ width: 2048, height: 720 });
  await page.goto("/");
  await waitForStartupReveal(page);
  await expect(page.locator("canvas").first()).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.mouse.move(900, 120);
  await page.mouse.wheel(0, 120);

  const activePanel = page.locator('.modal-panel[data-active="true"]');
  const scrollRoot = page.locator(".modal-scroll-root");

  await expect(
    page.getByRole("dialog", {
      name: "Portfolio sections",
    }),
  ).toBeVisible();
  await expect(activePanel).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator(".modal-backdrop")
        .evaluate((element) =>
          Number(
            getComputedStyle(element).getPropertyValue(
              "--modal-backdrop-opacity",
            ),
          ),
        ),
    )
    .toBeGreaterThan(0);

  const interruptedGestureTop = await scrollRoot.evaluate(
    (element) => element.scrollTop,
  );

  await page.mouse.wheel(0, 360);
  await expect
    .poll(() => scrollRoot.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(interruptedGestureTop);

  await wheelGesture(page);
  await expect(
    page.getByRole("dialog", {
      name: "Portfolio sections",
    }),
  ).toBeVisible();
  await expect
    .poll(() => scrollRoot.evaluate((element) => Math.round(element.scrollTop)))
    .toBeGreaterThan(0);
  await expect(activePanel).toContainText("File: about.modal");
  await expect(activePanel).toContainText("tobifetch");
  const sideBySideHostLine = activePanel.locator(
    ".modal-terminal-line-tobifetch-side-by-side:has(.modal-tobifetch-host)",
  );

  await expect(sideBySideHostLine).toBeVisible();
  const horizontalGap = await sideBySideHostLine.evaluate((line) => {
    const art = line.querySelector(".modal-tobifetch-art");
    const info = line.querySelector(".modal-tobifetch-info");

    if (!(art instanceof HTMLElement) || !(info instanceof HTMLElement)) {
      return -1;
    }

    return (
      info.getBoundingClientRect().left - art.getBoundingClientRect().right
    );
  });
  expect(horizontalGap).toBeGreaterThanOrEqual(0);
  await expect(
    activePanel.locator(".modal-tobifetch-host", {
      hasText: "tlivadar@uwaterloo",
    }),
  ).toHaveCSS("font-weight", "700");
  await expect(
    activePanel.locator(".modal-header-sprite").first(),
  ).toHaveAttribute("data-ascii-profile", "modal-header-planet-v2");
  await expect(
    activePanel.locator(".modal-tobifetch-art").first(),
  ).toHaveAttribute("data-ascii-profile", "tobifetch-portrait-v3");
  // The portrait is terminal output. Each row starts at column one and
  // contains one character per terminal cell, including leading spaces.
  const expectPortraitGrid = async () => {
    const art = activePanel.locator(".modal-tobifetch-art").first();
    await expect(art).toBeVisible();
    await expect
      .poll(() =>
        art.evaluate((row) => {
          const content = row.closest(".modal-terminal-line-content")!;
          const probe = row
            .closest(".modal-terminal-body")!
            .querySelector(".modal-tobifetch-measure span")!;
          const cell = probe.getBoundingClientRect().width / 24;
          const box = row.getBoundingClientRect();
          const line = content.getBoundingClientRect();
          return (
            Math.abs(box.left - line.left) < 0.1 &&
            Math.abs(box.height - line.height) < 0.1 &&
            Math.abs(box.width - (row.textContent ?? "").length * cell) < 1 &&
            getComputedStyle(row.firstElementChild!).fontSize ===
              getComputedStyle(content).fontSize
          );
        }),
      )
      .toBe(true);
  };
  await expectPortraitGrid();
  await expect(
    activePanel.locator(".modal-tobifetch-text-cyan", {
      hasText: "Hello dear reader!",
    }),
  ).toHaveCSS("color", "rgb(81, 199, 218)");
  await expect(
    activePanel.locator(".modal-tobifetch-text-purple", {
      hasText: "My name is Tobi",
    }),
  ).toHaveCSS("color", "rgb(175, 152, 230)");
  await expect(
    activePanel.locator(".modal-tobifetch-text-red", {
      hasText: "I deeply appreciate",
    }),
  ).toHaveCSS("color", "rgb(251, 125, 167)");

  await page.setViewportSize({ width: 640, height: 720 });

  const stackedInfoLines = activePanel.locator(
    ".modal-terminal-line-tobifetch-stacked-info",
  );
  const firstArtLine = activePanel
    .locator(".modal-terminal-line-fetch")
    .first();

  await expect(stackedInfoLines.first()).toBeVisible();
  await expect(firstArtLine).toBeVisible();
  await expectPortraitGrid();
  const verticalGap = await activePanel.evaluate((panel) => {
    const infoLines = Array.from(
      panel.querySelectorAll(".modal-terminal-line-tobifetch-stacked-info"),
    );
    const artLine = panel.querySelector(".modal-terminal-line-fetch");

    if (!(artLine instanceof HTMLElement) || infoLines.length === 0) {
      return -1;
    }

    const infoBottom = Math.max(
      ...infoLines.map((line) => line.getBoundingClientRect().bottom),
    );
    return artLine.getBoundingClientRect().top - infoBottom;
  });
  expect(verticalGap).toBeGreaterThanOrEqual(-1);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.keyboard.press("PageDown");
  await expect(activePanel).toContainText("File: resume.modal");
  await expect(page.getByRole("link", { name: "DOWNLOAD PDF" })).toBeVisible();
  await expect(
    page.locator(".modal-resume-pdf-page .textLayer").first(),
  ).toBeVisible({
    timeout: 20_000,
  });

  const resumeScrollTop = await scrollRoot.evaluate(
    (element) => element.scrollTop,
  );
  await page.mouse.move(900, 700);
  await page.mouse.wheel(0, 900);
  await expect
    .poll(() => scrollRoot.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(resumeScrollTop);

  await activePanel.getByRole("button", { name: "PORTFOLIO" }).click();
  await expect(activePanel).toContainText("File: portfolio.modal");
  await expect(activePanel).toContainText("work/shopify | main");
  await expect(activePanel).toContainText("personal/projects | main");
  await expect(
    activePanel.getByRole("heading", { name: "SHOPIFY: what I built" }),
  ).toBeAttached();
  await expect(
    activePanel.getByRole("heading", { name: "IDEANOTION: what I built" }),
  ).toBeAttached();
  await expect(
    activePanel.getByText("./what-i-built", { exact: true }),
  ).toHaveCount(2);
  await expect(
    activePanel.getByText("./what-i-learnt", { exact: true }),
  ).toHaveCount(0);
  await expect(
    activePanel.getByRole("button", { name: /hologram motion/i }),
  ).toHaveCount(0);
  const shopifyCards = activePanel.locator(".modal-story-cards").first();
  await expect(
    shopifyCards.locator(".modal-story-heading").first(),
  ).toContainText("00 // REPORT RELIABILITY");
  await expect(
    shopifyCards
      .locator(".modal-story-meta-label", { hasText: "IMPACT" })
      .first()
      .locator(
        "xpath=ancestor::div[contains(@class, 'modal-terminal-line-story')]",
      )
      .locator(".modal-story-meta-accent"),
  ).toHaveText(["r", "150", "a"]);
  await expect(
    shopifyCards
      .locator(".modal-story-meta-label", { hasText: "STACK" })
      .first()
      .locator(
        "xpath=ancestor::div[contains(@class, 'modal-terminal-line-story')]",
      )
      .locator(".modal-story-meta-accent"),
  ).toHaveText(["R", "T"]);
  const ideaNotionCards = activePanel.locator(".modal-story-cards").nth(1);
  await expect(
    ideaNotionCards
      .locator(".modal-story-meta-label", { hasText: "STACK" })
      .first()
      .locator(
        "xpath=ancestor::div[contains(@class, 'modal-terminal-line-story')]",
      )
      .locator(".modal-story-meta-accent"),
  ).toHaveText(["R", ".N", "O", "C"]);
  await expect(
    page.getByRole("link", { name: /portfolio-website/ }),
  ).toBeVisible();
  const firstStoryHero = activePanel.locator(".modal-story-hero").first();
  await firstStoryHero.scrollIntoViewIfNeeded();
  /* The shared renderer is an offscreen scratch surface: it is attached and
     sized, but never painted. Each hero presents through its own in-flow
     canvas so the compositor scrolls the scene with the modal. */
  const sharedRenderer = page.locator(
    '[data-testid="modal-shared-scene-layer"] canvas',
  );
  await expect(sharedRenderer).toBeAttached({ timeout: 20_000 });
  await expect(sharedRenderer).toHaveCSS("visibility", "hidden");
  await expect(
    firstStoryHero.locator("canvas.modal-shared-scene-view"),
  ).toHaveCount(1);
  await expect(
    firstStoryHero.locator('.modal-r3f-scene-poster[data-scene-ready="true"]'),
  ).toBeAttached({ timeout: 20_000 });

  await activePanel.getByRole("button", { name: "CONTACT ME" }).click();
  await expect(activePanel).toContainText("File: contact.modal");
  await expect(
    activePanel.getByRole("link", { name: "tlivadar@uwaterloo.ca" }),
  ).toBeVisible();

  await page.screenshot({
    animations: "disabled",
    fullPage: true,
    path: "test-results/modal-contact.png",
  });

  await activePanel.getByRole("button", { name: "Close section" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 10_000 });
});

test("keyboard navigation follows the file and progress tracks its scrollable range", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await waitForStartupReveal(page);
  const stack = page.locator(".modal-scroll-stack");
  await expect(stack).toHaveAttribute("inert", "");

  await page.keyboard.press("PageDown");
  const about = page.locator(".modal-panel").first();
  await expect(about.locator('[aria-current="page"]')).toBeFocused();
  await expect(about.locator(".modal-render-menu")).toHaveAttribute(
    "data-motion",
    "idle",
  );
  await expect(page.locator(".modal-resume-pdf-viewer")).toHaveCount(0);

  await about.getByRole("button", { name: "PORTFOLIO" }).press("Enter");
  const portfolio = page.locator(".modal-panel").nth(2);
  const meter = portfolio.locator(".modal-file-progress");
  await expect(portfolio.locator('[aria-current="page"]')).toBeFocused();
  await expect(meter).toHaveText("Top");

  // Adjacent sticky headers can appear together at a file boundary.
  const positions = await stack
    .locator(".modal-file-progress")
    .evaluateAll((labels) =>
      labels.map((label) => label.getBoundingClientRect().left),
    );
  expect(positions).toHaveLength(4);
  expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(1);

  const scrollFile = (fraction: number) =>
    portfolio.locator(".modal-panel-frame").evaluate((frame, fraction) => {
      const root = frame.closest(".modal-scroll-root")!;
      const bounds = frame.getBoundingClientRect();
      root.scrollTop +=
        bounds.top + (bounds.height - root.clientHeight) * fraction;
    }, fraction);
  await scrollFile(0.5);
  await expect(meter).toHaveText(/^(49|50)%$/);
  await scrollFile(1);
  await expect(meter).toHaveText("Bot");
  await page.keyboard.press("q");
  await expect(stack).toHaveAttribute("inert", "");
});

test("modal reveal scrolls continuously and closes from keyboard or backdrop", async ({
  page,
}) => {
  await page.goto("/");
  await waitForStartupReveal(page);

  const revealTop = await page.evaluate(() => window.innerHeight);
  const scrollRoot = page.locator(".modal-scroll-root");

  await page.mouse.move(900, 120);
  await page.mouse.wheel(0, 120);
  await expect(
    page.getByRole("dialog", {
      name: "Portfolio sections",
    }),
  ).toBeVisible();
  await page.keyboard.press("Shift+Q");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(() => scrollRoot.evaluate((element) => Math.round(element.scrollTop)))
    .toBe(0);

  await page.mouse.move(900, 120);
  await wheelGesture(page);
  await wheelGesture(page);
  await expect(
    page.getByRole("dialog", {
      name: "Portfolio sections",
    }),
  ).toBeVisible();
  await expect
    .poll(() => scrollRoot.evaluate((element) => Math.round(element.scrollTop)))
    .toBeGreaterThan(revealTop);

  await page.keyboard.press("q");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.mouse.move(900, 120);
  await wheelGesture(page);
  await wheelGesture(page);
  await expect(
    page.getByRole("dialog", {
      name: "Portfolio sections",
    }),
  ).toBeVisible();

  await page.mouse.click(8, revealTop / 2);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
