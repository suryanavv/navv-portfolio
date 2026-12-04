// Structured data (JSON-LD) for search engines and AI assistants, built from the site's content
// at build time so it always matches the page. No browser APIs: this runs in Node via vite.config.
import { PROFILE, WORK, PROJECTS, SKILL_GROUPS, EXPERTISE, LINKS } from "./data"

// Page title and descriptions, used in index.html (%SEO_TITLE%, %SEO_DESCRIPTION%, %SEO_SHORT%).
// The name, the handle and "frontend" come first: these are what people search for.
// Under ~60 characters so Google shows it whole; "frontend" is carried by the description.
export const SEO_TITLE = `${PROFILE.name} (${PROFILE.handle}) – Software Engineer`
export const SEO_DESCRIPTION = `${PROFILE.name} (${PROFILE.handle}) is a software engineer and frontend developer at Brightcone.ai in ${PROFILE.place}, building React and TypeScript interfaces, FastAPI backends on PostgreSQL, AWS infrastructure and AI voice agents.`
export const SEO_SHORT = `Software engineer and frontend developer at Brightcone.ai. React, TypeScript, FastAPI, PostgreSQL, AWS and AI voice agents.`

export function buildJsonLd(siteUrl: string, buildDate: string) {
  const person = `${siteUrl}/#person`
  const current = WORK.find((job) => !job.end)
  const [region, country] = PROFILE.place.split(",").map((part) => part.trim())

  const graph = [
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      url: `${siteUrl}/`,
      name: PROFILE.name,
      alternateName: [PROFILE.shortName, PROFILE.handle],
      inLanguage: "en",
      publisher: { "@id": person },
    },
    {
      "@type": "ProfilePage",
      "@id": `${siteUrl}/#profilepage`,
      url: `${siteUrl}/`,
      name: `${PROFILE.name}, ${PROFILE.role.toLowerCase()}`,
      isPartOf: { "@id": `${siteUrl}/#website` },
      mainEntity: { "@id": person },
      dateModified: buildDate,
      inLanguage: "en",
    },
    {
      "@type": "Person",
      "@id": person,
      name: PROFILE.name,
      givenName: PROFILE.shortName,
      familyName: PROFILE.name.split(" ").pop(),
      alternateName: PROFILE.alsoKnownAs,
      url: `${siteUrl}/`,
      image: `${siteUrl}/og-image.png`,
      email: `mailto:${PROFILE.email}`,
      jobTitle: ["Software Engineer", "Frontend Developer"],
      description: PROFILE.intro.join(" "),
      ...(current && {
        worksFor: { "@type": "Organization", name: current.company, ...(current.url && { url: current.url }) },
      }),
      address: { "@type": "PostalAddress", addressRegion: region, addressCountry: country },
      hasOccupation: {
        "@type": "Occupation",
        name: PROFILE.role,
        occupationLocation: { "@type": "State", name: region },
        skills: EXPERTISE.map((item) => item.title).join(", "),
      },
      knowsAbout: SKILL_GROUPS.flatMap((group) => group.skills.map((skill) => skill.name)),
      sameAs: LINKS.map((link) => link.href),
    },
    ...PROJECTS.map((project) => ({
      "@type": "SoftwareSourceCode",
      "@id": `${siteUrl}/#${project.slug}`,
      name: project.title,
      description: `${project.summary}. ${project.detail}`,
      url: project.live,
      codeRepository: project.repo,
      programmingLanguage: "TypeScript",
      image: `${siteUrl}${project.image}-1600.webp`,
      dateCreated: String(project.year),
      author: { "@id": person },
    })),
  ]

  // Escape "<" so the JSON can never close the surrounding <script> tag.
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }, null, 2).replace(/</g, "\\u003c")
}
