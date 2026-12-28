import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import experience from "./experience/experienceData";
import projects from "./projects/projectsData";
import skills from "./skills/skillsData";
import { createPublicData } from "./webmcp/publicPortfolio.mjs";
import { findModelContext, registerPortfolioTools } from "./webmcp/registerPortfolioTools.mjs";

const modelContext = findModelContext(document, navigator);
if (modelContext) {
  registerPortfolioTools(modelContext, createPublicData(experience, projects, skills).data);
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<App />);
