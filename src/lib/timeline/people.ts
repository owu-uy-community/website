import "server-only";

import { getTimeline, once } from "./data";
import type { TimelineCommunity, TimelineEvent, TimelinePerson, TimelineTalk } from "./types";

/*
 * The profiles (/timeline/personas), only the ones overrides.json people.keep lists: people.json
 * says who they are, the events say what each of them organized, and the talks they gave. Events
 * don't name anyone.
 */

export type GivenTalk = { event: TimelineEvent; talk: TimelineTalk };

/** Each profile's events and talks, oldest first */
const byPerson = once(() => {
  const events = new Map<string, TimelineEvent[]>();
  const talks = new Map<string, GivenTalk[]>();
  for (const event of getTimeline().events) {
    for (const { person } of event.organizers ?? []) events.set(person, [...(events.get(person) ?? []), event]);
    for (const talk of event.talks ?? [])
      for (const { person } of talk.speakers ?? [])
        if (person) talks.set(person, [...(talks.get(person) ?? []), { event, talk }]);
  }
  return { events, talks };
});

export type PersonPage = {
  person: TimelinePerson;
  events: TimelineEvent[];
  talks: GivenTalk[];
  /** Where they organized or spoke: how many events each */
  communities: { community: TimelineCommunity; events: number }[];
};

export function getPersonPage(slug: string): PersonPage | null {
  const { person: people, community } = getTimeline();
  const person = people.get(slug);
  if (!person) return null;
  const events = byPerson().events.get(slug) ?? [];
  const talks = byPerson().talks.get(slug) ?? [];
  const involved = new Set([...events, ...talks.map(({ event }) => event)]);

  // The communities they organized for or spoke at, then the ones whose team they're on without an event yet
  const slugs = [...new Set([...person.communities, ...(person.roles ?? []).map((role) => role.community)])];
  return {
    person,
    events,
    talks,
    communities: slugs.flatMap((key) => {
      const found = community.get(key);
      return found
        ? [{ community: found, events: [...involved].filter((event) => event.community === key).length }]
        : [];
    }),
  };
}
