# Kakshya Frontend Product Documentation

This directory contains the three approved frontend source-of-truth specifications for Kakshya.

## Documents

1. [Frontend Product Requirements Document v1.0](./Kakshya_Frontend_PRD_v1.0.md)  
   Defines product intent, frontend scope, user journeys, page responsibilities, states, responsive behavior, accessibility, quality gates, analytics, and release expectations.

2. [Frontend Technical Architecture Specification v1.0](./Kakshya_Frontend_Technical_Architecture_Specification_v1.0.md)  
   Defines the engineering architecture for the React frontend, including routing, state ownership, API contracts, authentication, live-class architecture, resource handling, offline behavior, localization, testing, observability, and delivery.

3. [Frontend Design System / Component Specification v1.0](./Kakshya_Frontend_Design_System_Component_Specification_v1.0.md)  
   Defines visual foundations, semantic tokens, layout rules, responsive behavior, component contracts, teaching-specific UI, live-class components, accessibility, motion, Figma structure, and frontend visual QA.

## Document hierarchy

When requirements conflict, use this order:

**PRD → Technical Architecture Specification → Design System / Component Specification → page implementation**

Product behavior should not be invented inside individual React pages. Material changes to user journeys, page responsibilities, architecture, or component contracts should be reflected in these documents first.
