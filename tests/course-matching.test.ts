import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildLayeredMatcher,
  COURSE_MIN_MATCH_SCORE,
  normalizeUser,
  type MatchProfile,
  type MatchableOpportunity,
} from "../src/lib/engine";
import { analyzeSkillGapsFallback } from "../src/lib/gemini";
import { getTopMatches, listCategory } from "../src/lib/queries";
import type { Opportunity, Profile } from "../src/lib/types";

function makeCourse(overrides: Partial<MatchableOpportunity> & { id: string; title: string }): MatchableOpportunity {
  return {
    category: "courses",
    organization: "Test Academy",
    description: "",
    tags: [],
    location: "Online",
    is_remote: true,
    is_free: true,
    reward: "Free",
    deadline: null,
    posted_at: "2026-11-01T00:00:00Z",
    ...overrides,
  };
}

function makeStudentProfile(overrides: Partial<MatchProfile> = {}): MatchProfile {
  return {
    user_type: "student",
    location: "Lahore",
    country: "Pakistan",
    open_to_remote: true,
    education: "BS Computer Science (3rd Year)",
    goals: "Become a full-stack cloud software engineer",
    skills: ["python", "javascript", "react", "html", "css", "git"],
    interests: ["web development", "cloud"],
    preferred_categories: ["internships", "courses", "hackathons"],
    ai_profile: {
      is_resume: true,
      headline: "",
      full_name: "Ali Student",
      user_type: "student",
      current_level: "",
      education: "BS Computer Science (3rd Year)",
      university: "FAST-NUCES",
      location: "Lahore",
      country: "Pakistan",
      goal: "Become a full-stack cloud software engineer",
      experience_years: 0.5,
      skills: ["python", "javascript", "react", "html", "css", "git"],
      interests: ["web development", "cloud"],
      gaps: ["aws", "docker", "kubernetes", "ci/cd", "sql", "system design", "python"],
    },
    ...overrides,
  };
}

describe("Gap-driven course matching algorithm", () => {
  it("strips already-known skills from gapSkills and separates exact gaps from broader gapDomains", () => {
    const user = normalizeUser(makeStudentProfile());

    // "python" was listed in gaps by mistake, but user already knows python -> filtered out
    assert.equal(user.gapSkills.has("python"), false);
    assert.equal(user.gapSkills.has("aws"), true);
    assert.equal(user.gapSkills.has("docker"), true);
    assert.equal(user.gapSkills.has("kubernetes"), true);
    assert.equal(user.gapSkills.has("ci/cd"), true);
    assert.equal(user.gapSkills.has("sql"), true);
    assert.equal(user.gapSkills.has("system design"), true);

    // Broader parent domains derived from gaps (not already exact skills)
    assert.equal(user.gapDomains.has("cloud"), true);
    assert.equal(user.gapDomains.has("devops"), true);
    assert.equal(user.gapDomains.has("aws"), false);
  });

  it("ranks exact missing-skill courses far above broad domain, redundant, and unrelated courses", () => {
    const evaluate = buildLayeredMatcher(makeStudentProfile());

    const awsCourse = evaluate(
      makeCourse({
        id: "aws-cp",
        title: "AWS Cloud Practitioner Essentials",
        organization: "AWS Skill Builder",
        description: "Foundational AWS cloud concepts, services, security and pricing.",
        tags: ["cloud", "beginner friendly"],
      }),
    );

    const dockerK8sCourse = evaluate(
      makeCourse({
        id: "mslearn-docker-k8s",
        title: "Deploy containerized applications with Docker and Kubernetes",
        organization: "Microsoft Learn",
        description: "Hands-on modules covering Docker images, container orchestration with Kubernetes, and CI/CD pipelines.",
        tags: ["devops", "cloud", "beginner friendly"],
      }),
    );

    const genericCloudCourse = evaluate(
      makeCourse({
        id: "mslearn-azure-fund",
        title: "Microsoft Azure Fundamentals: Describe cloud concepts",
        organization: "Microsoft Learn",
        description: "Learn general cloud computing concepts, cloud models, and Azure basics.",
        tags: ["cloud", "beginner friendly"],
      }),
    );

    const redundantFrontendCourse = evaluate(
      makeCourse({
        id: "fcc-rwd",
        title: "freeCodeCamp Responsive Web Design",
        organization: "freeCodeCamp",
        description: "Learn HTML and CSS by building responsive web pages.",
        tags: ["frontend", "beginner friendly"],
      }),
    );

    const unrelatedTeamsCourse = evaluate(
      makeCourse({
        id: "mslearn-teams",
        title: "Manage Microsoft Teams Phone and Voice Routing",
        organization: "Microsoft Learn",
        description: "Configure enterprise voice routing, auto attendants, and call queues in Microsoft Teams.",
        tags: ["customer support", "beginner friendly"],
      }),
    );

    // Geography has 0 weight on online courses
    assert.equal(awsCourse.layers.geography.max, 0);
    assert.equal(awsCourse.layers.geography.earned, 0);

    // Exact gap courses are strong matches and explain which skill gaps they close
    assert.ok(awsCourse.score >= 78, `expected AWS course >= 78, got ${awsCourse.score}`);
    assert.ok(dockerK8sCourse.score >= 85, `expected Docker/K8s course >= 85, got ${dockerK8sCourse.score}`);
    assert.ok(awsCourse.layers.skills.matchedGaps.includes("aws"));
    assert.ok(dockerK8sCourse.layers.skills.matchedGaps.includes("docker"));
    assert.ok(dockerK8sCourse.layers.skills.matchedGaps.includes("kubernetes"));
    assert.match(awsCourse.reasons[0] ?? "", /Closes skill gap/i);

    // Ordering: multi-gap exact >= single-gap exact > generic conceptual beginner cloud > redundant frontend > unrelated Teams
    assert.ok(
      awsCourse.score > genericCloudCourse.score + 15,
      `AWS (${awsCourse.score}) should strongly beat generic beginner cloud (${genericCloudCourse.score})`,
    );
    assert.ok(
      genericCloudCourse.score < COURSE_MIN_MATCH_SCORE,
      `Vague conceptual beginner cloud course (${genericCloudCourse.score}) should stay below ${COURSE_MIN_MATCH_SCORE}% cutoff for skilled user`,
    );
    assert.ok(
      redundantFrontendCourse.score <= 38,
      `Redundant HTML/CSS course should be capped <= 38, got ${redundantFrontendCourse.score}`,
    );
    assert.ok(
      unrelatedTeamsCourse.score <= 30,
      `Unrelated Teams Phone course should be capped <= 30, got ${unrelatedTeamsCourse.score}`,
    );
  });

  it("suppresses general CS/coding-101 beginner intros for skilled users while ranking intermediate missing-skill courses highest", () => {
    const evaluate = buildLayeredMatcher(makeStudentProfile());

    const intermediateDocker = evaluate(
      makeCourse({
        id: "mslearn-docker-int",
        title: "Deploy containerized applications with Docker and Kubernetes",
        organization: "Microsoft Learn",
        description: "Level: Intermediate (foundational knowledge recommended)\nDeploy Docker containers and Kubernetes clusters with CI/CD.",
        tags: ["devops", "cloud"],
      }),
    );

    const beginnerAws = evaluate(
      makeCourse({
        id: "aws-cp",
        title: "AWS Cloud Practitioner Essentials",
        organization: "AWS Skill Builder",
        description: "Level: Beginner\nFoundational AWS cloud concepts, services, security and pricing.",
        tags: ["cloud", "beginner friendly"],
      }),
    );

    const cs50xIntro = evaluate(
      makeCourse({
        id: "cs50x",
        title: "CS50x: Introduction to Computer Science",
        organization: "Harvard University",
        description: "Harvard's introduction to computer science and programming: C, Python, SQL, HTML, CSS and JavaScript.",
        tags: ["beginner friendly", "python", "sql", "algorithms"],
      }),
    );

    // Intermediate missing-skill course gets full level score (1.0) and beats beginner courses
    assert.equal(intermediateDocker.layers.experience.ratio, 1);
    assert.ok(
      intermediateDocker.score > beginnerAws.score,
      `Intermediate Docker/K8s (${intermediateDocker.score}) should outrank Beginner AWS (${beginnerAws.score})`,
    );

    // CS50x general intro must NOT be recommended to a student who already knows Python/JS/React/HTML/CSS
    assert.ok(
      cs50xIntro.score < COURSE_MIN_MATCH_SCORE && cs50xIntro.score <= 48,
      `CS50x general intro should be capped <= 48 for skilled student, got ${cs50xIntro.score}`,
    );
  });

  it("rewards focused single-skill courses instead of diluting them with a multi-topic denominator", () => {
    const evaluate = buildLayeredMatcher(makeStudentProfile());

    const focusedSqlCourse = evaluate(
      makeCourse({
        id: "sql-bootcamp",
        title: "Complete SQL Fundamentals",
        description: "Master queries, joins, indexing, and relational database design with SQL.",
        tags: ["sql", "beginner friendly"],
      }),
    );

    assert.ok(focusedSqlCourse.score >= 76, `focused SQL course should score >= 76, got ${focusedSqlCourse.score}`);
    assert.deepEqual(focusedSqlCourse.layers.skills.matchedGaps, ["sql"]);
  });

  it("does not falsely match ambiguous short skills like 'go' against plain English prose", () => {
    const evaluate = buildLayeredMatcher(
      makeStudentProfile({
        ai_profile: {
          ...makeStudentProfile().ai_profile!,
          gaps: ["go"],
        },
      }),
    );

    const proseCourse = evaluate(
      makeCourse({
        id: "marketing-go",
        title: "Go from beginner to confident presenter",
        description: "Learn how to go on stage and deliver great talks.",
        tags: ["business", "beginner friendly"],
      }),
    );

    const golangCourse = evaluate(
      makeCourse({
        id: "golang-course",
        title: "Learn Golang for Backend Services",
        description: "Build concurrent APIs with Go programming.",
        tags: ["go", "backend"],
      }),
    );

    assert.equal(proseCourse.layers.skills.matchedGaps.length, 0);
    assert.ok(proseCourse.score <= 30, `English 'go' prose course should be capped <= 30, got ${proseCourse.score}`);
    assert.ok(golangCourse.layers.skills.matchedGaps.includes("go"));
    assert.ok(golangCourse.score >= 80, `Real Golang course should score >= 80, got ${golangCourse.score}`);
  });

  it("recommends relevant courses for manual-onboarding users without CV gaps using unlearned interests", () => {
    const evaluate = buildLayeredMatcher({
      user_type: "student",
      location: "Islamabad",
      country: "Pakistan",
      open_to_remote: true,
      education: "BS Software Engineering",
      goals: "Learn machine learning and AI engineering",
      skills: ["python", "html"],
      interests: ["machine learning", "ai"],
      preferred_categories: ["courses", "internships"],
      ai_profile: null,
    });

    const mlCourse = evaluate(
      makeCourse({
        id: "cs50ai",
        title: "CS50's Introduction to AI with Python",
        description: "Search, optimization, machine learning, and neural networks using Python.",
        tags: ["ai", "machine learning", "python"],
      }),
    );

    const unrelatedCourse = evaluate(
      makeCourse({
        id: "teams-admin",
        title: "Configure Microsoft Teams Calling",
        description: "Voice routing and call queues.",
        tags: ["customer support"],
      }),
    );

    assert.ok(mlCourse.score >= 76, `ML course for manual user should score >= 76, got ${mlCourse.score}`);
    assert.ok(unrelatedCourse.score <= 30, `Unrelated course should be capped <= 30, got ${unrelatedCourse.score}`);
  });

  it("ranks intermediate missing-skill courses strictly above beginner courses for experienced professionals", () => {
    const evaluate = buildLayeredMatcher({
      user_type: "professional",
      location: "Karachi",
      country: "Pakistan",
      open_to_remote: true,
      education: "BS Computer Science",
      current_level: "Senior Backend Engineer",
      goals: "Move into cloud architecture with AWS",
      skills: ["java", "spring", "postgresql", "docker", "linux", "git", "rest api", "microservices"],
      interests: ["cloud"],
      preferred_categories: ["courses", "jobs"],
      ai_profile: {
        is_resume: true,
        headline: "",
        full_name: "Senior Dev",
        user_type: "professional",
        current_level: "Senior",
        education: "BS CS (Graduated 2019)",
        location: "Karachi",
        country: "Pakistan",
        goal: "Transition to AWS cloud architect",
        experience_years: 6,
        skills: ["java", "spring", "postgresql", "docker", "linux", "git", "rest api", "microservices"],
        interests: ["cloud"],
        gaps: ["aws", "terraform", "kubernetes"],
      },
    });

    const awsIntermediateCourse = evaluate(
      makeCourse({
        id: "aws-arch-int",
        title: "Architect Production Systems on AWS with Terraform and Kubernetes",
        description: "Level: Intermediate\nDesign scalable AWS cloud infrastructure with Terraform and Kubernetes.",
        tags: ["cloud", "devops"],
      }),
    );

    const awsBeginnerCourse = evaluate(
      makeCourse({
        id: "aws-cp",
        title: "AWS Cloud Practitioner Essentials",
        description: "Level: Beginner\nFoundational AWS cloud concepts, services, security and pricing.",
        tags: ["cloud", "beginner friendly"],
      }),
    );

    assert.equal(awsIntermediateCourse.layers.experience.ratio, 1);
    assert.ok(
      awsIntermediateCourse.score > awsBeginnerCourse.score + 10,
      `Intermediate AWS (${awsIntermediateCourse.score}) should clearly beat Beginner AWS (${awsBeginnerCourse.score}) for senior dev`,
    );
    assert.ok(awsBeginnerCourse.score >= 72, `Dedicated brand-new AWS gap course should still score >= 72, got ${awsBeginnerCourse.score}`);
  });

  it("gives 100% geography credit to eligible remote jobs/internships with low geography weight so skills dominate", () => {
    const evaluate = buildLayeredMatcher(makeStudentProfile());

    const strongRemoteIntern = evaluate({
      id: "remote-react-intern",
      category: "internships",
      title: "Remote Frontend & Python Engineering Intern",
      organization: "Global Tech",
      description: "Build React and Python web apps remotely. Open worldwide.",
      tags: ["react", "python", "javascript"],
      location: "Worldwide / Remote",
      is_remote: true,
      is_free: true,
      open_to_pakistan: "yes",
      deadline: null,
      posted_at: "2026-11-01T00:00:00Z",
    });

    const unrelatedRemoteIntern = evaluate({
      id: "remote-ruby-intern",
      category: "internships",
      title: "Remote Ruby on Rails & PHP Intern",
      organization: "Other Tech",
      description: "Build Ruby on Rails and PHP services remotely. Open worldwide.",
      tags: ["ruby", "php"],
      location: "Worldwide / Remote",
      is_remote: true,
      is_free: true,
      open_to_pakistan: "yes",
      deadline: null,
      posted_at: "2026-11-01T00:00:00Z",
    });

    assert.equal(strongRemoteIntern.layers.geography.ratio, 1, "Remote internship should earn 100% geography ratio");
    assert.equal(strongRemoteIntern.layers.geography.max, 8, "Geography weight on internships should be compact (8)");
    assert.ok(strongRemoteIntern.score >= 88, `Strong remote internship should score >= 88, got ${strongRemoteIntern.score}`);
    assert.ok(
      unrelatedRemoteIntern.score <= 38,
      `Zero-skill remote internship must stay capped <= 38, got ${unrelatedRemoteIntern.score}`,
    );
  });

  it("gives prerequisite readiness bonus when student knows the prerequisite and lacks the taught gap", () => {
    const evaluate = buildLayeredMatcher(
      makeStudentProfile({
        skills: ["python"],
        ai_profile: {
          ...makeStudentProfile().ai_profile!,
          skills: ["python"],
          gaps: ["machine learning", "ai"],
        },
      }),
    );

    const courseWithMetPrereq = evaluate(
      makeCourse({
        id: "cs50ai",
        title: "CS50's Introduction to AI with Python",
        description: JSON.stringify({
          schema_version: 1,
          enrichment_source: "gemini",
          enriched_at: "2026-11-28T00:00:00Z",
          summary: "Hands-on machine learning, neural networks, and AI search algorithms.",
          highlights: ["Free certificate", "Python AI projects"],
          classification: {
            audience: "all",
            experience_level: "beginner",
            employment_type: "course",
            work_mode: "online",
            domains: ["ai", "machine learning"],
          },
          eligibility: {
            eligible_countries: ["worldwide"],
            excluded_countries: [],
            open_to_pakistan: "yes",
            must_reside_in: [],
            work_authorization: null,
            visa_sponsorship: "not_applicable",
            age_limit: null,
            gpa_min: null,
            team_size: null,
            rules: ["Open worldwide"],
          },
          requirements: {
            required_skills: ["python"],
            preferred_skills: ["machine learning", "ai"],
            min_experience_years: null,
            max_experience_years: null,
            education_level: "any",
            education_fields: [],
            enrollment_required: null,
            languages_required: ["english"],
            other_requirements: [],
          },
          compensation: {
            is_free: true,
            amount: "Free certificate",
            currency: null,
            period: "unknown",
            funding_details: null,
          },
          deliverables_or_tasks: ["Complete AI projects in Python"],
        }),
        tags: ["ai", "machine learning", "python"],
      }),
    );

    assert.ok(courseWithMetPrereq.score >= 86, `expected >= 86 when gaps match and prereq met, got ${courseWithMetPrereq.score}`);
    assert.ok(courseWithMetPrereq.layers.skills.matchedGaps.includes("ai"));
    assert.ok(courseWithMetPrereq.layers.skills.matchedGaps.includes("machine learning"));
  });

  it("limits listed courses to COURSE_MIN_MATCH_SCORE+ and hides redundant/unrelated courses for skilled students", async () => {
    const fullProfile: Profile = {
      id: "user-courses",
      email: "student@example.pk",
      full_name: "Ali Student",
      avatar_url: null,
      avatar_preset: null,
      user_type: "student",
      headline: "CS Undergrad",
      current_level: "3rd Year",
      education: "BS Computer Science (3rd Year)",
      goals: "Become a full-stack cloud software engineer",
      location: "Lahore",
      country: "Pakistan",
      open_to_remote: true,
      skills: ["python", "javascript", "react", "html", "css", "git"],
      interests: ["web development", "cloud"],
      preferred_categories: ["internships", "courses"],
      experience: [],
      resume_path: null,
      resume_summary: null,
      ai_profile: makeStudentProfile().ai_profile!,
      onboarded: true,
      plan: "free",
      email_notifications: false,
      created_at: "2026-01-01T00:00:00Z",
    };

    const courseRows: Opportunity[] = [
      {
        id: "course-aws",
        source: "curated",
        external_id: "aws-cp",
        category: "courses",
        title: "AWS Cloud Practitioner Essentials",
        organization: "AWS Skill Builder",
        description: "Foundational AWS cloud concepts, services, security and pricing.",
        url: "https://skillbuilder.aws/",
        logo_url: null,
        location: "Online",
        is_remote: true,
        is_free: true,
        cost_kind: "free_programme",
        deadline_state: "rolling",
        open_to_pakistan: "yes",
        reward: "Free",
        tags: ["cloud", "beginner friendly"],
        starts_at: null,
        ends_at: null,
        deadline: null,
        posted_at: "2026-11-01T00:00:00Z",
        created_at: "2026-11-01T00:00:00Z",
      },
      {
        id: "course-redundant-html",
        source: "curated",
        external_id: "fcc-rwd",
        category: "courses",
        title: "freeCodeCamp Responsive Web Design",
        organization: "freeCodeCamp",
        description: "Learn HTML and CSS by building responsive web pages.",
        url: "https://www.freecodecamp.org/learn/",
        logo_url: null,
        location: "Online",
        is_remote: true,
        is_free: true,
        cost_kind: "free_programme",
        deadline_state: "rolling",
        open_to_pakistan: "yes",
        reward: "Free",
        tags: ["frontend", "beginner friendly"],
        starts_at: null,
        ends_at: null,
        deadline: null,
        posted_at: "2026-11-01T00:00:00Z",
        created_at: "2026-11-01T00:00:00Z",
      },
      {
        id: "course-unrelated-teams",
        source: "mslearn",
        external_id: "ms-teams",
        category: "courses",
        title: "Manage Microsoft Teams Phone and Voice Routing",
        organization: "Microsoft Learn",
        description: "Configure enterprise voice routing and call queues in Microsoft Teams.",
        url: "https://learn.microsoft.com/en-us/training/paths/teams/",
        logo_url: null,
        location: "Online",
        is_remote: true,
        is_free: true,
        cost_kind: "free_programme",
        deadline_state: "rolling",
        open_to_pakistan: "yes",
        reward: "Badge",
        tags: ["customer support", "beginner friendly"],
        starts_at: null,
        ends_at: null,
        deadline: null,
        posted_at: "2026-11-01T00:00:00Z",
        created_at: "2026-11-01T00:00:00Z",
      },
    ];

    const makeListMock = (rows: Opportunity[]) =>
      ({
        from: () => ({
          select: () => ({
            eq: () => ({
              or: () => ({
                or: () => ({
                  order: () => ({
                    order: () => ({
                      range: (from: number, to: number) =>
                        Promise.resolve({ data: rows.slice(from, to + 1), error: null }),
                    }),
                  }),
                }),
              }),
            }),
          }),
        }),
      }) as never;

    // 1. Student with missing AWS skill sees ONLY AWS (>= 65%), not redundant HTML/CSS or unrelated Teams
    const listed = await listCategory(makeListMock(courseRows), fullProfile, "courses", { sort: "match", page: 1 });
    assert.equal(listed.total, 1);
    assert.equal(listed.items[0]?.id, "course-aws");
    assert.ok((listed.items[0]?.score ?? 0) >= COURSE_MIN_MATCH_SCORE);

    // 2. Student who ALREADY knows AWS/cloud and has no matching gaps sees 0 unnecessary courses
    const alreadySkilledProfile: Profile = {
      ...fullProfile,
      skills: [...fullProfile.skills, "aws", "cloud"],
      ai_profile: {
        ...fullProfile.ai_profile!,
        skills: [...fullProfile.skills, "aws", "cloud"],
        gaps: [],
      },
    };
    const skilledListed = await listCategory(makeListMock(courseRows), alreadySkilledProfile, "courses", {
      sort: "match",
      page: 1,
    });
    assert.equal(skilledListed.total, 0, "Already-skilled student should not be shown low-scoring redundant courses");

    // 3. getTopMatches also filters out courses below COURSE_MIN_MATCH_SCORE
    const topMock = {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: () =>
                Promise.resolve({
                  data: courseRows.map((o) => ({ score: 80, reasons: [], opportunity: o })),
                  error: null,
                }),
            }),
          }),
        }),
      }),
    } as never;
    const top = await getTopMatches(topMock, fullProfile.id, 60, fullProfile);
    assert.deepEqual(
      top.map((o) => o.id),
      ["course-aws"],
    );
  });

  it("never matches courses on broad umbrella words ('backend', 'engineering') or vendor-spam MS Learn courses, and ranks 3-skill jobs above 1-skill stub jobs", () => {
    const evaluate = buildLayeredMatcher({
      user_type: "student",
      location: "Lahore",
      country: "Pakistan",
      open_to_remote: true,
      education: "BS Computer Science (3rd Year)",
      goals: "Full Stack and AI Software Engineer",
      skills: ["python", "javascript", "react", "node", "html", "css", "git", "machine learning"],
      interests: ["backend", "engineering", "ai", "web development"],
      preferred_categories: ["jobs", "courses", "internships"],
      ai_profile: null,
    });

    // Screenshot 1 regression tests: ASP.NET, Copilot Studio, Dataverse, Databricks, Cosmos DB, GitHub lifecycle
    const copilotCourse = evaluate(
      makeCourse({
        id: "ms-copilot",
        title: "Integrate agents with enterprise systems in Microsoft Copilot Studio",
        description: "Level: Intermediate\nCovers: microsoft copilot studio",
        tags: ["ai", "backend"],
      }),
    );
    const aspnetCourse = evaluate(
      makeCourse({
        id: "ms-aspnet",
        title: "Understand ASP.NET Core fundamentals",
        description: "Level: Intermediate\nCovers: dotnet, aspnet core, vs",
        tags: ["backend", "c#"],
      }),
    );
    const databricksCourse = evaluate(
      makeCourse({
        id: "ms-databricks",
        title: "Set up and configure an Azure Databricks environment",
        description: "Level: Intermediate\nCovers: azure databricks",
        tags: ["engineering", "data science"],
      }),
    );
    const dockerK8sCourse = evaluate(
      makeCourse({
        id: "ms-docker-k8s",
        title: "Deploy containerized applications with Docker and Kubernetes",
        description: "Level: Intermediate\nBuild Docker images and deploy with Kubernetes and CI/CD.",
        tags: ["devops", "cloud"],
      }),
    );

    assert.ok(copilotCourse.score < COURSE_MIN_MATCH_SCORE, `Copilot Studio should stay < 65%, got ${copilotCourse.score}`);
    assert.ok(aspnetCourse.score < COURSE_MIN_MATCH_SCORE, `ASP.NET Core should stay < 65%, got ${aspnetCourse.score}`);
    assert.ok(databricksCourse.score < COURSE_MIN_MATCH_SCORE, `Azure Databricks should stay < 65%, got ${databricksCourse.score}`);
    assert.ok(dockerK8sCourse.score >= 90, `Docker & K8s should score >= 90%, got ${dockerK8sCourse.score}`);

    // Screenshot 2 regression tests: 3-skill Full Stack Node job must beat 1-tag ML stub, Electron.js, and DevOps jobs
    const fullStackNodeJob = evaluate({
      id: "job-fs-node",
      category: "jobs",
      title: "Full Stack Developer (node.js)",
      organization: "Delta Capita",
      description: "Remote Full Stack Developer role using JavaScript, Node.js, React, and REST API.",
      tags: ["javascript", "node", "fullstack"],
      location: "Remote",
      is_remote: true,
      is_free: true,
      open_to_pakistan: "yes",
      deadline: null,
      posted_at: null,
    });
    const oneTagMlJob = evaluate({
      id: "job-1tag-ml",
      category: "jobs",
      title: "Junior Machine Learning Engineer",
      organization: "micro1",
      description: "Remote Junior Machine Learning Engineer role at micro1. Open worldwide.",
      tags: ["machine learning"],
      location: "Worldwide",
      is_remote: true,
      is_free: true,
      open_to_pakistan: "yes",
      deadline: null,
      posted_at: null,
    });
    const electronJob = evaluate({
      id: "job-electron",
      category: "jobs",
      title: "Software Engineer (Electron.js)",
      organization: "micro1",
      description: "Remote Tech Job. For applicants worldwide.",
      tags: ["javascript"],
      location: "Worldwide",
      is_remote: true,
      is_free: true,
      open_to_pakistan: "yes",
      deadline: null,
      posted_at: null,
    });
    const devopsJob = evaluate({
      id: "job-devops",
      category: "jobs",
      title: "DevOps Engineer (Vac DST)",
      organization: "Logos",
      description: "Remote Tech Job. Open worldwide.",
      tags: ["devops"],
      location: "Remote - Anywhere",
      is_remote: true,
      is_free: true,
      open_to_pakistan: "yes",
      deadline: null,
      posted_at: null,
    });

    assert.equal(fullStackNodeJob.layers.skills.ratio, 1, "Full Stack Node job should earn 100% skills ratio");
    assert.ok(fullStackNodeJob.score >= 82, `Full Stack Node job should score >= 82%, got ${fullStackNodeJob.score}`);
    assert.ok(
      fullStackNodeJob.score > oneTagMlJob.score + 15,
      `Multi-skill Full Stack job (${fullStackNodeJob.score}) must clearly beat 1-tag ML stub (${oneTagMlJob.score})`,
    );
    assert.ok(electronJob.score <= 60, `Electron.js job (missing Electron) should be <= 60%, got ${electronJob.score}`);
    assert.ok(devopsJob.score <= 45, `1-tag DevOps job for non-DevOps user should be <= 45%, got ${devopsJob.score}`);
  });

  it("gives basic/foundational missing skills and courses when manual skills are new or unrelated to the user's goal", () => {
    // 1. Manual user whose current skills (frontend) are UNRELATED to their goal (Machine Learning & AI)
    const unrelatedGoalGaps = analyzeSkillGapsFallback({
      skills: ["html", "css", "javascript", "react"],
      interests: [],
      goal: "Become a machine learning and AI engineer",
      user_type: "student",
    });

    assert.ok(unrelatedGoalGaps.includes("python"), "Unrelated ML goal should include foundational python");
    assert.ok(unrelatedGoalGaps.includes("machine learning"), "Unrelated ML goal should include machine learning");
    assert.ok(unrelatedGoalGaps.includes("data science"), "Unrelated ML goal should include data science");
    assert.equal(unrelatedGoalGaps.includes("react"), false, "Must never repeat existing skills");
    assert.equal(unrelatedGoalGaps.includes("typescript"), false, "Should not judge gaps from unrelated frontend skills");

    const switcherMatcher = buildLayeredMatcher({
      user_type: "student",
      location: "Lahore",
      country: "Pakistan",
      open_to_remote: true,
      education: "BS Computer Science",
      goals: "Become a machine learning and AI engineer",
      skills: ["html", "css", "javascript", "react"],
      interests: [],
      preferred_categories: ["courses"],
      ai_profile: {
        full_name: "Switcher Student",
        headline: "",
        user_type: "student",
        current_level: "",
        education: "BS Computer Science",
        location: "Lahore",
        country: "Pakistan",
        goal: "Become a machine learning and AI engineer",
        skills: ["html", "css", "javascript", "react"],
        interests: [],
        gaps: unrelatedGoalGaps,
      },
    });

    const foundationalMlCourse = switcherMatcher(
      makeCourse({
        id: "intro-ml-py",
        title: "CS50's Introduction to AI with Python",
        description: "Foundational machine learning, search, and AI using Python.",
        tags: ["ai", "machine learning", "python", "beginner friendly"],
      }),
    );

    const redundantFrontendCourse = switcherMatcher(
      makeCourse({
        id: "fcc-rwd",
        title: "freeCodeCamp Responsive Web Design",
        description: "Learn HTML and CSS by building responsive web pages.",
        tags: ["frontend", "beginner friendly"],
      }),
    );

    assert.ok(
      foundationalMlCourse.score >= 80,
      `Foundational AI/Python course for unrelated-skills user should score >= 80, got ${foundationalMlCourse.score}`,
    );
    assert.ok(
      redundantFrontendCourse.score <= 38,
      `Redundant HTML/CSS course should stay <= 38, got ${redundantFrontendCourse.score}`,
    );

    // 2. Completely new user with 0 skills targeting web development gets basic web skills & beginner course
    const newWebGaps = analyzeSkillGapsFallback({
      skills: [],
      interests: [],
      goal: "Learn frontend web development from scratch",
      user_type: "student",
    });
    assert.ok(newWebGaps.includes("html"));
    assert.ok(newWebGaps.includes("css"));
    assert.ok(newWebGaps.includes("javascript"));

    // 3. User whose skills ARE already related to their ML goal gets next-level ML gaps (not python/pandas)
    const relatedMlGaps = analyzeSkillGapsFallback({
      skills: ["python", "pandas", "scikit-learn"],
      interests: ["machine learning"],
      goal: "Become a production AI and machine learning engineer",
      user_type: "student",
    });
    assert.equal(relatedMlGaps.includes("python"), false);
    assert.equal(relatedMlGaps.includes("pandas"), false);
    assert.ok(relatedMlGaps.includes("deep learning") || relatedMlGaps.includes("pytorch"));
  });
});
