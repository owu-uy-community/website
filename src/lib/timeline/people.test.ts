import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, test } from "vitest";

import { getTimeline } from "./data";

/*
 * The history names no one, on the real dataset (content/timeline): only the profiles
 * overrides.json `people.keep` lists are published, events name no one else, and no announcement,
 * summary or alt text (which name people) comes back with a sync.
 */

const overrides = JSON.parse(readFileSync(path.join(process.cwd(), "content/timeline/overrides.json"), "utf8")) as {
  people?: { keep?: string[] };
};
const keep = new Set(overrides.people?.keep);

describe("people in the timeline", () => {
  const { events, people } = getTimeline();
  const profiles = new Set(people.map((person) => person.slug));

  test("the only profiles are the ones people.keep lists", () => {
    expect(people.length).toBeGreaterThan(0);
    expect(
      people
        .filter((person) => !keep.has(person.slug) && !(person.meetup && keep.has(person.meetup)))
        .map((p) => p.slug)
    ).toStrictEqual([]);
  });

  test("events name only people with a profile, as organizers or speakers", () => {
    const named = events.flatMap((event) => [
      ...(event.organizers ?? []).map((organizer) => organizer.person),
      ...(event.talks ?? []).flatMap((talk) => (talk.speakers ?? []).map((speaker) => speaker.person ?? speaker.name)),
    ]);
    expect(named.filter((slug) => !profiles.has(slug))).toStrictEqual([]);
  });

  test("no event carries an announcement, a summary or alt text", () => {
    expect(events.filter((event) => "description" in event || "summary" in event).map((e) => e.slug)).toStrictEqual([]);
    // OWU's own photos (data.ts) carry theirs; the dataset's don't
    expect(
      events.flatMap((event) => (event.photos ?? []).filter((photo) => photo.source !== "OWU" && photo.alt))
    ).toStrictEqual([]);
  });
});
