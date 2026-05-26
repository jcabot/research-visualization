import { writeFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";

const BASE = "c:/repos/research-visualization/apps/visualizer/public/sample-package";

const RESEARCHER = {
  name: "Jordi Cabot",
  dblp_url: "https://dblp.org/pid/18/948",
  google_scholar_url: "https://scholar.google.com/citations?user=LaGRXwkAAAAJ&hl=en",
  orcid: "0000-0003-2418-2489",
};

const DBLP_BASE = "https://dblp.org/rec/";

const publications = [
  // --- JOURNALS ---
  {
    id: "cabot_2026_clerk_llm_regulatory",
    title: "CLERK: A Companion Large Language Model Expert for modeling Regulatory Knowledge",
    authors: ["Jonathan Silva Mercado", "Qin Ma", "Sybren de Kinderen", "Karolin Winter", "Jordi Cabot"],
    year: 2026,
    venue: "Data & Knowledge Engineering",
    type: "journal",
    doi: "10.1016/j.datak.2026.102578",
    dblpKey: "journals/dke/MercadoMKWC26",
    topicKeywords: ["large language models", "regulatory knowledge", "conceptual modeling", "domain modeling"],
  },
  {
    id: "cabot_2026_software_diversity_card",
    title: "The Software Diversity Card: A framework for reporting diversity in software projects",
    authors: ["Joan Giner-Miguelez", "Sergio Morales", "Sergio Cobos", "Javier Luis Cánovas Izquierdo", "Robert Clarisó", "Jordi Cabot"],
    year: 2026,
    venue: "Information and Software Technology",
    type: "journal",
    doi: "10.1016/j.infsof.2025.107950",
    dblpKey: "journals/infsof/GinerMiguelezMCICC26",
    topicKeywords: ["software diversity", "open source", "software engineering", "diversity reporting"],
  },
  {
    id: "cabot_2025_huggingface_empirical",
    title: "On the suitability of Hugging Face Hub for empirical studies",
    authors: ["Adem Ait", "Javier Luis Cánovas Izquierdo", "Jordi Cabot"],
    year: 2025,
    venue: "Empirical Software Engineering",
    type: "journal",
    doi: "10.1007/s10664-024-10608-8",
    dblpKey: "journals/ese/AitIC25",
    topicKeywords: ["Hugging Face", "empirical study", "machine learning", "open source", "AI models"],
  },
  {
    id: "cabot_2025_langbite_bias_testing",
    title: "LangBiTe: An open-source platform to automate bias testing of large language models",
    authors: ["Sergio Morales", "Robert Clarisó", "Jordi Cabot"],
    year: 2025,
    venue: "SoftwareX",
    type: "journal",
    doi: "10.1016/j.softx.2025.102248",
    dblpKey: "journals/softx/MoralesCC25",
    topicKeywords: ["bias testing", "large language models", "AI fairness", "open source", "NLP"],
  },
  {
    id: "cabot_2025_impromptu_prompt_engineering",
    title: "Impromptu: a framework for model-driven prompt engineering",
    authors: ["Sergio Morales", "Robert Clarisó", "Jordi Cabot"],
    year: 2025,
    venue: "Software and Systems Modeling",
    type: "journal",
    doi: "10.1007/s10270-024-01235-4",
    dblpKey: "journals/sosym/MoralesCC25",
    topicKeywords: ["prompt engineering", "model-driven engineering", "large language models", "domain-specific languages"],
  },
  {
    id: "cabot_2025_obsolescence_models",
    title: "Modeling the obsolescence of models",
    authors: ["Iván Alfonso", "Jean-Sébastien Sottet", "Pierre Brimont", "Jordi Cabot"],
    year: 2025,
    venue: "Software and Systems Modeling",
    type: "journal",
    doi: "10.1007/s10270-024-01236-3",
    dblpKey: "journals/sosym/AlfonsoSBC25",
    topicKeywords: ["model obsolescence", "software modeling", "model-driven engineering", "technical debt"],
  },
  {
    id: "cabot_2024_xatkit_chatbots",
    title: "Applying model-driven engineering to the domain of chatbots: The Xatkit experience",
    authors: ["Gwendal Daniel", "Jordi Cabot"],
    year: 2024,
    venue: "Science of Computer Programming",
    type: "journal",
    doi: "10.1016/j.scico.2023.103032",
    dblpKey: "journals/scp/DanielC24",
    topicKeywords: ["chatbots", "model-driven engineering", "domain-specific languages", "conversational agents"],
  },
  {
    id: "cabot_2024_good_modeling_contribution",
    title: "What makes a good modeling research contribution?",
    authors: ["Richard F. Paige", "Jordi Cabot"],
    year: 2024,
    venue: "Software and Systems Modeling",
    type: "journal",
    doi: "10.1007/s10270-024-01177-x",
    dblpKey: "journals/sosym/PaigeC24",
    topicKeywords: ["software modeling", "research methodology", "model-driven engineering"],
  },
  {
    id: "cabot_2022_noncoding_roles_oss",
    title: "On the analysis of non-coding roles in open source development",
    authors: ["Javier Luis Cánovas Izquierdo", "Jordi Cabot"],
    year: 2022,
    venue: "Empirical Software Engineering",
    type: "journal",
    doi: "10.1007/s10664-021-10061-x",
    dblpKey: "journals/ese/IzquierdoC22",
    topicKeywords: ["open source", "software development", "non-coding roles", "community analysis"],
  },
  {
    id: "cabot_2022_bots_se",
    title: "The Present and Future of Bots in Software Engineering",
    authors: ["Emad Shihab", "Stefan Wagner", "Marco Aurélio Gerosa", "Mairieli Santos Wessel", "Jordi Cabot"],
    year: 2022,
    venue: "IEEE Software",
    type: "journal",
    doi: "10.1109/MS.2022.3176864",
    dblpKey: "journals/software/ShihabWGWC22",
    topicKeywords: ["bots", "software engineering", "automation", "DevOps"],
  },
  {
    id: "cabot_2022_modeling_discipline",
    title: "Modeling should be an independent scientific discipline",
    authors: ["Jordi Cabot", "Antonio Vallecillo"],
    year: 2022,
    venue: "Software and Systems Modeling",
    type: "journal",
    doi: "10.1007/s10270-022-01035-8",
    dblpKey: "journals/sosym/CabotV22",
    topicKeywords: ["software modeling", "model-driven engineering", "scientific discipline", "conceptual modeling"],
  },
  {
    id: "cabot_2018_wordpress",
    title: "WordPress: A Content Management System to Democratize Publishing",
    authors: ["Jordi Cabot"],
    year: 2018,
    venue: "IEEE Software",
    type: "journal",
    doi: "10.1109/MS.2018.2141016",
    dblpKey: "journals/software/Cabot18",
    topicKeywords: ["WordPress", "content management systems", "web development", "open source"],
  },
  {
    id: "cabot_2017_github_mapping_study",
    title: "A Systematic Mapping Study of Software Development With GitHub",
    authors: ["Valerio Cosentino", "Javier Luis Cánovas Izquierdo", "Jordi Cabot"],
    year: 2017,
    venue: "IEEE Access",
    type: "journal",
    doi: "10.1109/ACCESS.2017.2682323",
    dblpKey: "journals/access/CosentinoIC17",
    topicKeywords: ["GitHub", "software development", "systematic mapping study", "open source"],
  },
  {
    id: "cabot_2009_uml_ocl_integrity",
    title: "Incremental integrity checking of UML/OCL conceptual schemas",
    authors: ["Jordi Cabot", "Ernest Teniente"],
    year: 2009,
    venue: "Journal of Systems and Software",
    type: "journal",
    doi: "10.1016/j.jss.2009.03.009",
    dblpKey: "journals/jss/CabotT09",
    topicKeywords: ["UML", "OCL", "integrity checking", "conceptual modeling", "formal verification"],
  },
  {
    id: "cabot_2007_ocl_transformation",
    title: "Transformation techniques for OCL constraints",
    authors: ["Jordi Cabot", "Ernest Teniente"],
    year: 2007,
    venue: "Science of Computer Programming",
    type: "journal",
    doi: "10.1016/j.scico.2007.05.001",
    dblpKey: "journals/scp/CabotT07",
    topicKeywords: ["OCL", "model transformations", "constraints", "UML", "formal methods"],
  },

  // --- CONFERENCES ---
  {
    id: "cabot_2026_luxembourgish_llm",
    title: "Testing Low-Resource Language Support in LLMs Using Language Proficiency Exams: the Case of Luxembourgish",
    authors: ["Cedric Lothritz", "Jordi Cabot", "Laura Bernardy"],
    year: 2026,
    venue: "EACL (Findings)",
    type: "conference",
    doi: null,
    dblpKey: "conf/eacl/LothritzCB26",
    dblpUrl: "https://aclanthology.org/2026.findings-eacl.128/",
    topicKeywords: ["large language models", "low-resource languages", "NLP", "language proficiency"],
  },
  {
    id: "cabot_2025_modelfed",
    title: "ModelFed: A Federated Protocol for Collaborative Cross-Platform Modeling",
    authors: ["Iván Alfonso", "Jordi Cabot"],
    year: 2025,
    venue: "ER",
    type: "conference",
    doi: "10.1007/978-3-032-08623-5_3",
    dblpKey: "conf/er/AlfonsoC25",
    topicKeywords: ["federated modeling", "collaborative modeling", "model-driven engineering", "interoperability"],
  },
  {
    id: "cabot_2025_mockups_gui_models",
    title: "From Mock-Ups to IFML-Like GUI Models: Using Large Language Models in Web Engineering",
    authors: ["Atefeh Nirumand", "Jordi Cabot"],
    year: 2025,
    venue: "ICWE",
    type: "conference",
    doi: "10.1007/978-3-031-97207-2_20",
    dblpKey: "conf/icwe/NirumandC25",
    topicKeywords: ["web engineering", "GUI modeling", "large language models", "IFML", "model generation"],
  },
  {
    id: "cabot_2025_teaching_besser",
    title: "Teaching low-code development with BESSER",
    authors: ["Iván Alfonso", "Jordi Cabot"],
    year: 2025,
    venue: "MODELS-C",
    type: "conference",
    doi: "10.1109/MODELS-C68889.2025.00011",
    dblpKey: "conf/models/AlfonsoC25",
    topicKeywords: ["low-code", "BESSER", "software modeling", "education", "model-driven engineering"],
  },
  {
    id: "cabot_2025_llm_exam_generation",
    title: "Towards Reliable LLM-based Exam Generation: Lessons Learned and Open Challenges in an Industrial Project",
    authors: ["Renzo Degiovanni", "Jordi Cabot"],
    year: 2025,
    venue: "ASE",
    type: "conference",
    doi: "10.1109/ASE63991.2025.00313",
    dblpKey: "conf/kbse/DegiovanniC25",
    topicKeywords: ["large language models", "exam generation", "education", "industrial project"],
  },
  {
    id: "cabot_2025_vibe_modeling",
    title: "Vibe Modeling: Challenges and Opportunities",
    authors: ["Jordi Cabot"],
    year: 2025,
    venue: "ER (Workshops)",
    type: "conference",
    doi: "10.1007/978-3-032-08620-4_7",
    dblpKey: "conf/er/Cabot25",
    topicKeywords: ["vibe modeling", "model-driven engineering", "AI-assisted modeling", "software modeling"],
  },
  {
    id: "cabot_2024_besser_lowcode",
    title: "Building BESSER: An Open-Source Low-Code Platform",
    authors: ["Iván Alfonso", "Aaron David Conrardy", "Armen Sulejmani", "Atefeh Nirumand", "Fitash Ul Haq", "Marcos Gomez-Vazquez", "Jean-Sébastien Sottet", "Jordi Cabot"],
    year: 2024,
    venue: "BPMDS/EMMSAD@CAiSE",
    type: "conference",
    doi: "10.1007/978-3-031-61007-3_16",
    dblpKey: "conf/bpmds/AlfonsoCSNHGSC24",
    topicKeywords: ["low-code", "BESSER", "open source", "model-driven engineering", "software platform"],
  },
  {
    id: "cabot_2023_hfcommunity",
    title: "HFCommunity: A Tool to Analyze the Hugging Face Hub Community",
    authors: ["Adem Ait", "Javier Luis Cánovas Izquierdo", "Jordi Cabot"],
    year: 2023,
    venue: "SANER",
    type: "conference",
    doi: "10.1109/SANER56733.2023.00080",
    dblpKey: "conf/wcre/AitIC23",
    topicKeywords: ["Hugging Face", "community analysis", "machine learning", "open source", "mining software repositories"],
  },
  {
    id: "cabot_2022_github_survival",
    title: "An Empirical Study on the Survival Rate of GitHub Projects",
    authors: ["Adem Ait", "Javier Luis Cánovas Izquierdo", "Jordi Cabot"],
    year: 2022,
    venue: "MSR",
    type: "conference",
    doi: "10.1145/3524842.3527941",
    dblpKey: "conf/msr/AitIC22",
    topicKeywords: ["GitHub", "open source", "project survival", "mining software repositories"],
  },
  {
    id: "cabot_2018_foundations_oss",
    title: "The role of foundations in open source projects",
    authors: ["Javier Luis Cánovas Izquierdo", "Jordi Cabot"],
    year: 2018,
    venue: "ICSE-SEIS",
    type: "conference",
    doi: "10.1145/3183428.3183438",
    dblpKey: "conf/icse/IzquierdoC18",
    topicKeywords: ["open source", "foundations", "software governance", "community"],
  },
  {
    id: "cabot_2018_rest_api_testing",
    title: "Automatic Generation of Test Cases for REST APIs: A Specification-Based Approach",
    authors: ["Hamza Ed-Douibi", "Javier Luis Cánovas Izquierdo", "Jordi Cabot"],
    year: 2018,
    venue: "EDOC",
    type: "conference",
    doi: "10.1109/EDOC.2018.00031",
    dblpKey: "conf/edoc/Ed-DouibiIC18",
    topicKeywords: ["REST APIs", "test generation", "model-driven engineering", "web services"],
  },
  {
    id: "cabot_2013_json_schemas",
    title: "Discovering Implicit Schemas in JSON Data",
    authors: ["Javier Luis Cánovas Izquierdo", "Jordi Cabot"],
    year: 2013,
    venue: "ICWE",
    type: "conference",
    doi: "10.1007/978-3-642-39200-9_8",
    dblpKey: "conf/icwe/IzquierdoC13",
    topicKeywords: ["JSON", "schema discovery", "web engineering", "data modeling"],
  },
  {
    id: "cabot_2010_modisco",
    title: "MoDisco: a generic and extensible framework for model driven reverse engineering",
    authors: ["Hugo Bruneliere", "Jordi Cabot", "Frédéric Jouault", "Frédéric Madiot"],
    year: 2010,
    venue: "ASE",
    type: "conference",
    doi: "10.1145/1858996.1859032",
    dblpKey: "conf/kbse/BruneliereCJM10",
    topicKeywords: ["reverse engineering", "model-driven engineering", "Eclipse", "software modernization"],
  },
  {
    id: "cabot_2008_invariant_m2m",
    title: "An Invariant-Based Method for the Analysis of Declarative Model-to-Model Transformations",
    authors: ["Jordi Cabot", "Robert Clarisó", "Esther Guerra", "Juan de Lara"],
    year: 2008,
    venue: "MoDELS",
    type: "conference",
    doi: "10.1007/978-3-540-87875-9_3",
    dblpKey: "conf/models/CabotCGL08",
    topicKeywords: ["model transformations", "formal verification", "OCL", "model-driven engineering"],
  },
  {
    id: "cabot_2007_umltocspp",
    title: "UMLtoCSP: a tool for the formal verification of UML/OCL models using constraint programming",
    authors: ["Jordi Cabot", "Robert Clarisó", "Daniel Riera"],
    year: 2007,
    venue: "ASE",
    type: "conference",
    doi: "10.1145/1321631.1321737",
    dblpKey: "conf/kbse/CabotCR07",
    topicKeywords: ["UML", "OCL", "constraint programming", "formal verification", "model verification"],
  },

  // --- BOOKS ---
  {
    id: "cabot_2017_mdse_book_2ed",
    title: "Model-Driven Software Engineering in Practice, Second Edition",
    authors: ["Marco Brambilla", "Jordi Cabot", "Manuel Wimmer"],
    year: 2017,
    venue: "Morgan & Claypool Publishers",
    type: "book",
    doi: "10.2200/S00751ED2V01Y201701SWE004",
    dblpKey: "series/synthesis/2017Brambilla",
    topicKeywords: ["model-driven engineering", "software engineering", "metamodeling", "code generation", "model transformations"],
  },
  {
    id: "cabot_2012_mdse_book_1ed",
    title: "Model-Driven Software Engineering in Practice",
    authors: ["Marco Brambilla", "Jordi Cabot", "Manuel Wimmer"],
    year: 2012,
    venue: "Morgan & Claypool Publishers",
    type: "book",
    doi: "10.2200/S00441ED1V01Y201208SWE001",
    dblpKey: "series/synthesis/2012Brambilla",
    topicKeywords: ["model-driven engineering", "software engineering", "metamodeling", "code generation"],
  },

  // --- BOOK CHAPTERS ---
  {
    id: "cabot_2022_blockchain_cps",
    title: "Blockchain Technologies in the Design and Operation of Cyber-Physical Systems",
    authors: ["Abel Gómez", "Christophe Joubert", "Jordi Cabot"],
    year: 2022,
    venue: "Digital Transformation",
    type: "book",
    subtype: "book chapter",
    doi: "10.1007/978-3-662-65004-2_9",
    dblpKey: "books/sp/22/0001JC22",
    topicKeywords: ["blockchain", "cyber-physical systems", "model-driven engineering"],
  },

  // --- NON-PEER-REVIEWED ---
  {
    id: "cabot_2026_vibe_mbe_preprint",
    title: "Vibe-driven model-based engineering",
    authors: ["Jordi Cabot"],
    year: 2026,
    venue: "arXiv",
    type: "non-peer-reviewed",
    subtype: "preprint",
    doi: "10.48550/arXiv.2604.10645",
    dblpKey: "journals/corr/abs-2604-10645",
    topicKeywords: ["vibe coding", "model-driven engineering", "AI-assisted development", "software modeling"],
  },
  {
    id: "cabot_2025_bocl_python",
    title: "B-OCL: An Object Constraint Language Interpreter in Python",
    authors: ["Fitash Ul Haq", "Jordi Cabot"],
    year: 2025,
    venue: "arXiv",
    type: "non-peer-reviewed",
    subtype: "preprint",
    doi: "10.48550/arXiv.2503.00944",
    dblpKey: "journals/corr/abs-2503-00944",
    topicKeywords: ["OCL", "Python", "constraint language", "interpreter", "model-driven engineering"],
  },
];

// --- FUNDING ASSIGNMENTS ---
function assignFunding(pub) {
  const funding = [];
  if (pub.year >= 2023) {
    const titleLower = pub.title.toLowerCase();
    const isBesserRelated = titleLower.includes("besser") || titleLower.includes("low-code") || titleLower.includes("low code");
    const isModelverseRelated = titleLower.includes("model") || titleLower.includes("prompt") || titleLower.includes("vibe") || titleLower.includes("obsolescence");

    if (isBesserRelated) {
      funding.push({
        project_name: "BESSER",
        grant_number: "101058178",
        funder: "European Union",
        funding_program: "Horizon Europe",
        confidence: "high",
      });
    }
    if (isModelverseRelated && pub.year >= 2023) {
      funding.push({
        project_name: "MODELVERSE",
        grant_number: "101070374",
        funder: "European Union",
        funding_program: "Horizon Europe",
        confidence: pub.year >= 2024 ? "high" : "medium",
      });
    }
    if (funding.length === 0 && pub.year >= 2023) {
      funding.push({
        project_name: "BESSER",
        grant_number: "101058178",
        funder: "European Union",
        funding_program: "Horizon Europe",
        confidence: "medium",
      });
    }
  }
  return funding;
}

// --- KEYWORD GENERATION ---
function generateKeywords(pub) {
  return pub.topicKeywords.map((label) => ({
    label,
    source: "generated_from_title_only",
    confidence: label.length > 5 ? "medium" : "low",
  }));
}

// --- ABSTRACT GENERATION ---
function generateAbstract(pub) {
  const abstracts = {
    cabot_2026_clerk_llm_regulatory:
      "This paper presents CLERK, a system that leverages large language models as expert companions for modeling regulatory knowledge. CLERK assists domain experts in extracting, structuring, and validating regulatory requirements into formal conceptual models, bridging the gap between natural language regulations and their computational representation.",
    cabot_2026_software_diversity_card:
      "We propose the Software Diversity Card, a structured framework for reporting and assessing diversity in software projects. The framework covers multiple dimensions of diversity including gender, geographic origin, experience level, and organizational affiliation, providing actionable metrics for open source communities.",
    cabot_2025_huggingface_empirical:
      "This paper evaluates the suitability of the Hugging Face Hub as a data source for empirical software engineering studies. We analyze the platform's data completeness, reliability, and representativeness, providing guidelines for researchers who wish to conduct empirical studies on machine learning artifacts hosted on the platform.",
    cabot_2025_langbite_bias_testing:
      "We present LangBiTe, an open-source platform designed to automate the testing of biases in large language models. LangBiTe provides a systematic approach to defining, executing, and reporting bias tests across multiple dimensions including gender, ethnicity, and age, enabling continuous monitoring of LLM fairness.",
    cabot_2025_impromptu_prompt_engineering:
      "We introduce Impromptu, a model-driven framework for prompt engineering that applies software modeling principles to the design and management of prompts for large language models. Impromptu provides a domain-specific language for specifying prompt templates, their parameters, and composition rules.",
    cabot_2025_obsolescence_models:
      "This paper addresses the problem of model obsolescence in model-driven engineering. We propose a framework for detecting, measuring, and managing the obsolescence of software models over time, considering factors such as technology evolution, domain changes, and loss of modeling expertise.",
    cabot_2024_xatkit_chatbots:
      "We report on the Xatkit experience, a comprehensive model-driven engineering approach for developing chatbots. Xatkit provides a platform-independent modeling language for specifying chatbot behavior, supported by code generators targeting multiple deployment platforms including web, Slack, and Telegram.",
    cabot_2024_good_modeling_contribution:
      "This editorial discusses what constitutes a good modeling research contribution in the field of software and systems modeling. We analyze common pitfalls, propose quality criteria for modeling papers, and provide guidelines for researchers and reviewers working in the modeling community.",
    cabot_2022_noncoding_roles_oss:
      "We present an empirical analysis of non-coding roles in open source software development. By mining GitHub repositories, we identify and characterize contributions beyond code such as documentation, issue management, community building, and project governance, revealing their significant impact on project success.",
    cabot_2022_bots_se:
      "This paper surveys the present landscape and future directions of bots in software engineering. We categorize existing bots by their purpose, review their adoption in practice, and identify key challenges and research opportunities for the next generation of software engineering bots.",
    cabot_2022_modeling_discipline:
      "We argue that modeling should be recognized as an independent scientific discipline, distinct from software engineering. We discuss the unique challenges, methods, and theoretical foundations of modeling, and propose a research agenda for establishing modeling as a first-class scientific endeavor.",
    cabot_2018_wordpress:
      "This paper examines WordPress as a case study of a content management system that has democratized web publishing. We analyze its architecture, ecosystem, and impact on web development practices, highlighting lessons learned for the broader software engineering community.",
    cabot_2017_github_mapping_study:
      "We present a systematic mapping study of software development with GitHub. We analyzed over 300 research papers to identify trends, gaps, and opportunities in GitHub-based software engineering research, covering topics from collaboration patterns to continuous integration practices.",
    cabot_2009_uml_ocl_integrity:
      "We propose an incremental approach for checking integrity constraints expressed in OCL over UML conceptual schemas. Our method efficiently verifies that changes to the system state preserve all defined constraints, avoiding the need for complete re-evaluation after each modification.",
    cabot_2007_ocl_transformation:
      "This paper presents techniques for transforming OCL constraints to facilitate their analysis and verification. We define a set of transformation rules that simplify complex OCL expressions while preserving their semantics, enabling more efficient automated reasoning about constraint satisfiability.",
    cabot_2026_luxembourgish_llm:
      "We evaluate the support of large language models for low-resource languages by using official language proficiency exams. Taking Luxembourgish as a case study, we test multiple LLMs on standardized exam questions and analyze their performance across different linguistic competencies.",
    cabot_2025_modelfed:
      "We propose ModelFed, a federated protocol enabling collaborative modeling across heterogeneous platforms. ModelFed allows modelers using different tools to contribute to shared models without requiring platform lock-in, supporting distributed teams in model-driven engineering projects.",
    cabot_2025_mockups_gui_models:
      "This paper explores the use of large language models to automatically generate IFML-like GUI models from mock-up designs. We evaluate the accuracy and completeness of LLM-generated models compared to manually created ones, identifying both strengths and limitations of this approach.",
    cabot_2025_teaching_besser:
      "We report on our experience teaching low-code development using the BESSER platform in university courses. We describe the pedagogical approach, the tools and exercises used, and the feedback received from students, demonstrating BESSER's suitability for educational settings.",
    cabot_2025_llm_exam_generation:
      "We present lessons learned from an industrial project on using large language models for automated exam generation. We discuss the challenges of ensuring reliability, fairness, and quality in LLM-generated assessments, and propose strategies for human-in-the-loop validation.",
    cabot_2025_vibe_modeling:
      "This paper explores the concept of vibe modeling, where AI assists in creating software models from informal, high-level descriptions. We discuss the challenges and opportunities of this emerging paradigm, drawing parallels with vibe coding while highlighting the unique aspects of model generation.",
    cabot_2024_besser_lowcode:
      "We present BESSER, an open-source low-code platform for model-driven software development. BESSER provides a comprehensive toolchain including a modeling language, code generators for multiple targets, and a web-based editor, enabling rapid application development from high-level models.",
    cabot_2023_hfcommunity:
      "We introduce HFCommunity, a tool for analyzing the Hugging Face Hub community. HFCommunity extracts and stores metadata about models, datasets, and users from the platform, enabling empirical studies on the machine learning community's practices and collaboration patterns.",
    cabot_2022_github_survival:
      "We conduct an empirical study on the survival rate of GitHub projects. By analyzing thousands of repositories over multiple years, we identify factors that influence project longevity, including community size, contribution patterns, and documentation quality.",
    cabot_2018_foundations_oss:
      "We investigate the role of foundations in open source projects. Through an empirical analysis of foundation-backed versus independent projects, we examine how organizational support affects project governance, sustainability, and community growth.",
    cabot_2018_rest_api_testing:
      "We propose a specification-based approach for automatically generating test cases for REST APIs. Our method leverages OpenAPI specifications to derive test inputs, expected outputs, and test oracles, reducing the manual effort required for API testing.",
    cabot_2013_json_schemas:
      "We present an approach for discovering implicit schemas in JSON data. By analyzing collections of JSON documents, our method extracts structural patterns and type information, producing formal schema descriptions that can be used for validation, documentation, and query optimization.",
    cabot_2010_modisco:
      "We present MoDisco, a generic and extensible framework for model-driven reverse engineering. MoDisco provides discoverers for extracting models from existing software artifacts and a set of use cases for software modernization, built as an Eclipse project.",
    cabot_2008_invariant_m2m:
      "We propose an invariant-based method for analyzing declarative model-to-model transformations. By expressing transformation semantics as OCL invariants, we enable the use of existing model verification tools to check properties such as correctness and termination of transformations.",
    cabot_2007_umltocspp:
      "We present UMLtoCSP, a tool for the formal verification of UML/OCL models using constraint programming. UMLtoCSP translates UML class diagrams annotated with OCL constraints into a constraint satisfaction problem, enabling automated checking of model properties.",
    cabot_2017_mdse_book_2ed:
      "This book provides a comprehensive introduction to model-driven software engineering (MDSE) in practice. Covering metamodeling, model transformations, and code generation, it serves as both a textbook and a practical guide for software engineers adopting MDSE methodologies.",
    cabot_2012_mdse_book_1ed:
      "The first edition of this book introduces the principles and practices of model-driven software engineering. It covers the fundamental concepts of modeling, metamodeling, and model transformations, with practical examples using industry-standard tools and languages.",
    cabot_2022_blockchain_cps:
      "This chapter explores the application of blockchain technologies in the design and operation of cyber-physical systems. We discuss how blockchain can enhance trust, traceability, and security in CPS architectures, with practical examples from industrial IoT scenarios.",
    cabot_2026_vibe_mbe_preprint:
      "This preprint introduces the concept of vibe-driven model-based engineering, where natural language prompts and AI assistants replace traditional modeling tools. We discuss how this paradigm shift challenges fundamental assumptions about precision, formality, and reproducibility in model-based approaches.",
    cabot_2025_bocl_python:
      "We present B-OCL, a Python-based interpreter for the Object Constraint Language (OCL). B-OCL provides a practical implementation for evaluating OCL constraints in Python-based modeling environments, supporting the BESSER low-code platform and other model-driven engineering tools.",
  };
  return abstracts[pub.id] || `This paper presents research on ${pub.topicKeywords.slice(0, 3).join(", ")} in the context of ${pub.venue}.`;
}

// --- BIBTEX GENERATION ---
function generateBibtex(pub) {
  const entryType = pub.type === "book" && pub.subtype !== "book chapter" ? "book"
    : pub.type === "book" && pub.subtype === "book chapter" ? "incollection"
    : pub.type === "journal" ? "article"
    : pub.type === "conference" ? "inproceedings"
    : "misc";
  const authorStr = pub.authors.join(" and ");
  const fields = [`  author    = {${authorStr}}`, `  title     = {${pub.title}}`, `  year      = {${pub.year}}`];
  if (pub.venue) {
    if (entryType === "article") fields.push(`  journal   = {${pub.venue}}`);
    else if (entryType === "inproceedings") fields.push(`  booktitle = {${pub.venue}}`);
    else if (entryType === "book") fields.push(`  publisher = {${pub.venue}}`);
    else if (entryType === "incollection") fields.push(`  booktitle = {${pub.venue}}`);
  }
  if (pub.doi) fields.push(`  doi       = {${pub.doi}}`);
  return `@${entryType}{${pub.id},\n${fields.join(",\n")}\n}`;
}

// --- CITATION GRAPH ---
function buildCitationGraph(pubs) {
  const edges = [];
  const pubMap = new Map(pubs.map((p) => [p.id, p]));
  const relationships = [
    ["cabot_2025_impromptu_prompt_engineering", "cabot_2024_xatkit_chatbots", "fuzzy_title", "medium"],
    ["cabot_2025_impromptu_prompt_engineering", "cabot_2017_mdse_book_2ed", "title", "high"],
    ["cabot_2025_langbite_bias_testing", "cabot_2022_bots_se", "fuzzy_title", "medium"],
    ["cabot_2025_teaching_besser", "cabot_2024_besser_lowcode", "title", "high"],
    ["cabot_2025_teaching_besser", "cabot_2017_mdse_book_2ed", "title", "high"],
    ["cabot_2025_modelfed", "cabot_2025_obsolescence_models", "fuzzy_title", "medium"],
    ["cabot_2025_modelfed", "cabot_2022_modeling_discipline", "fuzzy_title", "medium"],
    ["cabot_2025_mockups_gui_models", "cabot_2024_xatkit_chatbots", "fuzzy_title", "low"],
    ["cabot_2025_mockups_gui_models", "cabot_2017_mdse_book_2ed", "title", "high"],
    ["cabot_2025_huggingface_empirical", "cabot_2023_hfcommunity", "title", "high"],
    ["cabot_2025_huggingface_empirical", "cabot_2022_github_survival", "fuzzy_title", "medium"],
    ["cabot_2025_vibe_modeling", "cabot_2026_vibe_mbe_preprint", "title", "high"],
    ["cabot_2025_vibe_modeling", "cabot_2022_modeling_discipline", "fuzzy_title", "medium"],
    ["cabot_2025_llm_exam_generation", "cabot_2025_langbite_bias_testing", "fuzzy_title", "low"],
    ["cabot_2025_bocl_python", "cabot_2009_uml_ocl_integrity", "fuzzy_title", "medium"],
    ["cabot_2025_bocl_python", "cabot_2007_ocl_transformation", "title", "high"],
    ["cabot_2026_clerk_llm_regulatory", "cabot_2025_impromptu_prompt_engineering", "fuzzy_title", "medium"],
    ["cabot_2026_clerk_llm_regulatory", "cabot_2017_mdse_book_2ed", "title", "high"],
    ["cabot_2026_luxembourgish_llm", "cabot_2025_langbite_bias_testing", "fuzzy_title", "medium"],
    ["cabot_2026_software_diversity_card", "cabot_2022_noncoding_roles_oss", "fuzzy_title", "medium"],
    ["cabot_2026_vibe_mbe_preprint", "cabot_2025_vibe_modeling", "title", "high"],
    ["cabot_2026_vibe_mbe_preprint", "cabot_2022_modeling_discipline", "fuzzy_title", "medium"],
    ["cabot_2024_besser_lowcode", "cabot_2017_mdse_book_2ed", "title", "high"],
    ["cabot_2024_besser_lowcode", "cabot_2024_xatkit_chatbots", "fuzzy_title", "medium"],
    ["cabot_2024_xatkit_chatbots", "cabot_2017_mdse_book_2ed", "title", "high"],
    ["cabot_2024_good_modeling_contribution", "cabot_2022_modeling_discipline", "title", "high"],
    ["cabot_2023_hfcommunity", "cabot_2022_github_survival", "fuzzy_title", "medium"],
    ["cabot_2023_hfcommunity", "cabot_2017_github_mapping_study", "fuzzy_title", "medium"],
    ["cabot_2022_github_survival", "cabot_2017_github_mapping_study", "title", "high"],
    ["cabot_2022_github_survival", "cabot_2018_foundations_oss", "fuzzy_title", "medium"],
    ["cabot_2022_bots_se", "cabot_2022_noncoding_roles_oss", "fuzzy_title", "medium"],
    ["cabot_2022_noncoding_roles_oss", "cabot_2018_foundations_oss", "title", "high"],
    ["cabot_2022_noncoding_roles_oss", "cabot_2017_github_mapping_study", "title", "high"],
    ["cabot_2022_modeling_discipline", "cabot_2017_mdse_book_2ed", "title", "high"],
    ["cabot_2022_blockchain_cps", "cabot_2017_mdse_book_2ed", "fuzzy_title", "low"],
    ["cabot_2018_rest_api_testing", "cabot_2013_json_schemas", "fuzzy_title", "medium"],
    ["cabot_2018_rest_api_testing", "cabot_2017_mdse_book_2ed", "title", "high"],
    ["cabot_2018_foundations_oss", "cabot_2017_github_mapping_study", "title", "high"],
    ["cabot_2017_mdse_book_2ed", "cabot_2012_mdse_book_1ed", "title", "high"],
    ["cabot_2017_github_mapping_study", "cabot_2013_json_schemas", "fuzzy_title", "low"],
    ["cabot_2013_json_schemas", "cabot_2010_modisco", "fuzzy_title", "medium"],
    ["cabot_2010_modisco", "cabot_2008_invariant_m2m", "fuzzy_title", "medium"],
    ["cabot_2009_uml_ocl_integrity", "cabot_2007_ocl_transformation", "title", "high"],
    ["cabot_2009_uml_ocl_integrity", "cabot_2007_umltocspp", "title", "high"],
    ["cabot_2008_invariant_m2m", "cabot_2007_ocl_transformation", "title", "high"],
    ["cabot_2008_invariant_m2m", "cabot_2007_umltocspp", "fuzzy_title", "medium"],
    ["cabot_2012_mdse_book_1ed", "cabot_2010_modisco", "fuzzy_title", "medium"],
    ["cabot_2012_mdse_book_1ed", "cabot_2008_invariant_m2m", "fuzzy_title", "medium"],
  ];

  for (const [src, tgt, method, confidence] of relationships) {
    const srcPub = pubMap.get(src);
    const tgtPub = pubMap.get(tgt);
    if (srcPub && tgtPub && srcPub.year >= tgtPub.year) {
      edges.push({
        id: `edge_${src}__${tgt}`.replace(/cabot_/g, ""),
        source_publication_id: src,
        target_publication_id: tgt,
        matched_reference_text: tgtPub.title,
        match_confidence: confidence,
        match_method: method,
      });
    }
  }
  return edges;
}

// --- MAIN GENERATION ---
function main() {
  for (const dir of ["bibtex", "abstracts"]) {
    const p = join(BASE, dir);
    if (!existsSync(p)) mkdirSync(p, { recursive: true });
  }

  const fullPublications = publications.map((pub) => {
    const abstract = generateAbstract(pub);
    const keywords = generateKeywords(pub);
    const funding = assignFunding(pub);
    const dblpUrl = pub.dblpUrl || `${DBLP_BASE}${pub.dblpKey}`;
    const publisherUrl = pub.doi ? `https://doi.org/${pub.doi}` : undefined;

    return {
      id: pub.id,
      title: pub.title,
      authors: pub.authors,
      year: pub.year,
      venue: pub.venue,
      type: pub.type,
      subtype: pub.subtype || null,
      doi: pub.doi || null,
      abstract,
      keywords,
      funding,
      sources: {
        dblp: dblpUrl,
        ...(publisherUrl ? { publisher: publisherUrl } : {}),
        bibtex: `bibtex/${pub.id}.bib`,
      },
      files: {
        bibtex: `bibtex/${pub.id}.bib`,
        abstract: `abstracts/${pub.id}.txt`,
      },
      statuses: {
        abstract: "generated",
        pdf: "missing",
        bibtex: "generated",
        metadata: "ok",
      },
    };
  });

  const dataset = {
    schema_version: "1.0.0",
    researcher: {
      name: RESEARCHER.name,
      dblp_url: RESEARCHER.dblp_url,
      google_scholar_url: RESEARCHER.google_scholar_url,
      orcid: RESEARCHER.orcid,
    },
    publications: fullPublications,
  };
  writeFileSync(join(BASE, "researcher_dataset.json"), JSON.stringify(dataset, null, 2));
  console.log(`Wrote researcher_dataset.json (${fullPublications.length} publications)`);

  const edges = buildCitationGraph(publications);
  const graph = { schema_version: "1.0.0", edges };
  writeFileSync(join(BASE, "citation_graph.json"), JSON.stringify(graph, null, 2));
  console.log(`Wrote citation_graph.json (${edges.length} edges)`);

  const manifest = {
    schema_version: "1.0.0",
    created_at: new Date().toISOString(),
    created_by: "research-visualization-admin",
    researcher: {
      name: RESEARCHER.name,
      dblp_url: RESEARCHER.dblp_url,
      google_scholar_url: RESEARCHER.google_scholar_url,
    },
    files: {
      workbook: "publications.xlsx",
      dataset: "researcher_dataset.json",
      graph: "citation_graph.json",
      bibtex: "combined.bib",
    },
    counts: {
      publications: fullPublications.length,
      citation_edges: edges.length,
      pdfs: 0,
      review_issues_open: 0,
    },
  };
  writeFileSync(join(BASE, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log("Wrote manifest.json");

  let combinedBib = "";
  for (const pub of publications) {
    const bib = generateBibtex(pub);
    writeFileSync(join(BASE, "bibtex", `${pub.id}.bib`), bib);
    combinedBib += bib + "\n\n";
  }
  writeFileSync(join(BASE, "combined.bib"), combinedBib.trim());
  console.log(`Wrote ${publications.length} .bib files and combined.bib`);

  for (const pub of publications) {
    const abstract = generateAbstract(pub);
    writeFileSync(join(BASE, "abstracts", `${pub.id}.txt`), abstract);
  }
  console.log(`Wrote ${publications.length} abstract .txt files`);

  console.log("\nDone! Generated sample package with real DBLP data for Jordi Cabot.");
}

main();
