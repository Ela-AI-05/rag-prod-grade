Generate a boundary-level data flow diagram for the current project using Mermaid MCP.

Follow these rules:
1. Read the source code files to understand the data flow
2. Create a non-technical, easy-to-understand diagram — NO code references, function names, or variable names
3. Use simple descriptions like "Fetches web pages", "Reads PDF files", etc.
4. Show clear system boundaries: External Sources, System Boundary (with inner layers), End User
5. Show descriptions as Mermaid tooltips (not inline text) so they appear on hover
6. Use consistent color scheme:
   - External sources: fill:#ffd8a8,stroke:#f59e0b
   - Ingestion/Loaders: fill:#a5d8ff,stroke:#4a9eed
   - Processing: fill:#d0bfff,stroke:#8b5cf6
   - Storage: fill:#b2f2bb,stroke:#22c55e
   - Query/Output: fill:#eebefa,stroke:#8b5cf6
   - End User: fill:#ffd8a8,stroke:#f59e0b
7. Generate the diagram as SVG file saved to assets/ folder
8. Show the generated diagram inline after saving

If the user provides a specific file with $ARGUMENTS, focus the diagram on that file's data flow. Otherwise, diagram the entire project.
