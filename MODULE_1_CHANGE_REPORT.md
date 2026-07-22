# BERRIES PRIVATE TEACHER — Sprint 1 Module 1 Change Report

## Goal
Establish the first board-first classroom architecture module: one Universal Search entry point that works above the permanent classroom board.

## Added
### UniversalSearchEngine
- Searches classroom materials and physical/digital teaching tools from one query.
- Ranks exact, prefix, and partial matches.
- Keeps search logic separate from the classroom screen for future providers such as web, games, AI, and external resources.

### UniversalSearchPanel
- Floating, draggable panel rendered inside the board frame.
- Does not navigate away from or hide the classroom.
- Supports material Open, Board, and Present actions.
- Supports direct insertion of teaching tools onto the board.
- Uses real image thumbnails through signed storage URLs when available.
- Uses material metadata preview/thumbnail URLs when supplied.

## Modified
### LiveClassroomScreen
- Added one magnifying-glass Universal Search entry point.
- Mounted Universal Search inside the classroom board frame.
- Reused the existing material viewer, presentation engine, board material insertion, and teaching-tool insertion.

### BerriesClassroom index
- Exported the Universal Search engine and panel.

## Not changed
- Ride, Marketplace, Wallet, Clothing, and other Berries services.
- Private Teacher matching, registration, tracking, admin, earnings, or lesson routing.
- Supabase schema, functions, policies, or storage configuration.
- Existing connected-display implementation.

## Module boundary
This module provides the permanent board-first search shell and local classroom providers only. External web/search providers, games, and AI are intentionally reserved for later modules so they can plug into the same Universal Search engine without redesigning the classroom.
