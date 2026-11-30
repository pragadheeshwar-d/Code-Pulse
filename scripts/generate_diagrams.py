import matplotlib.pyplot as plt
import matplotlib.patches as patches
import os

os.makedirs(r"e:\Progress Tracker\docs\diagrams", exist_ok=True)
diag_dir = r"e:\Progress Tracker\docs\diagrams"

def save_fig(fig, filename):
    path = os.path.join(diag_dir, filename)
    fig.savefig(path, dpi=300, bbox_inches='tight', facecolor='white')
    plt.close(fig)
    print(f"Saved: {path}")

# ==============================================================================
# Figure 1.1: CodePulse Multi-Platform Ingestion Ecosystem Overview
# ==============================================================================
def make_fig_1_1():
    fig, ax = plt.subplots(figsize=(10, 5.5))
    ax.axis('off')
    
    # Title
    ax.text(0.5, 0.95, "CodePulse Multi-Platform Telemetry Ingestion Ecosystem", ha='center', va='center', fontsize=14, fontweight='bold', color='#1A365D')
    
    # Source Platforms (Top Row)
    platforms = [
        ("LeetCode", "GraphQL API\nAC Solves & Calendar", "#FFA116", 0.12),
        ("CodeChef", "Profile & Div Scraper\nRating & Stars", "#5B4638", 0.37),
        ("GeeksforGeeks", "Practice Profile API\nCoding Scores", "#2F8D46", 0.63),
        ("Codeforces", "Official REST API\nElo Ratings & Contests", "#1890FF", 0.88),
    ]
    
    for name, desc, col, x in platforms:
        box = patches.FancyBboxPatch((x-0.10, 0.70), 0.20, 0.16, boxstyle="round,pad=0.02,rounding_size=0.03", ec=col, fc='#F7FAFC', lw=2)
        ax.add_patch(box)
        ax.text(x, 0.80, name, ha='center', va='center', fontsize=11, fontweight='bold', color=col)
        ax.text(x, 0.74, desc, ha='center', va='center', fontsize=8.5, color='#4A5568')
        # Arrow down
        ax.annotate('', xy=(x, 0.54), xytext=(x, 0.70), arrowprops=dict(arrowstyle="->", lw=1.8, color='#718096'))

    # Collector Engine (Middle)
    col_box = patches.FancyBboxPatch((0.15, 0.38), 0.70, 0.16, boxstyle="round,pad=0.02,rounding_size=0.03", ec='#2B6CB0', fc='#EBF8FF', lw=2.5)
    ax.add_patch(col_box)
    ax.text(0.5, 0.49, "CodePulse Resilient Ingestion & Normalization Engine", ha='center', va='center', fontsize=12, fontweight='bold', color='#2B6CB0')
    ax.text(0.5, 0.42, "• 5000ms Resilient Timeout  • In-Memory Question Cache  • Standardized 3-Tier Difficulty (Easy/Med/Hard)  • 16 Core DSA Mappings", ha='center', va='center', fontsize=9, color='#2D3748')

    # Arrow to DB
    ax.annotate('', xy=(0.35, 0.22), xytext=(0.35, 0.38), arrowprops=dict(arrowstyle="->", lw=1.8, color='#718096'))
    ax.annotate('', xy=(0.65, 0.22), xytext=(0.65, 0.38), arrowprops=dict(arrowstyle="->", lw=1.8, color='#718096'))

    # Database & Analytics (Bottom Row)
    db_box = patches.FancyBboxPatch((0.10, 0.06), 0.38, 0.16, boxstyle="round,pad=0.02,rounding_size=0.03", ec='#38A169', fc='#F0FFF4', lw=2)
    ax.add_patch(db_box)
    ax.text(0.29, 0.16, "SQLite 3 WAL Relational Store", ha='center', va='center', fontsize=11, fontweight='bold', color='#276749')
    ax.text(0.29, 0.10, "11 Tables • Foreign Key Cascades\nSub-2ms Query Execution Latency", ha='center', va='center', fontsize=8.5, color='#2D3748')

    ui_box = patches.FancyBboxPatch((0.52, 0.06), 0.38, 0.16, boxstyle="round,pad=0.02,rounding_size=0.03", ec='#805AD5', fc='#FAF5FF', lw=2)
    ax.add_patch(ui_box)
    ax.text(0.71, 0.16, "Cloudflare Edge Analytics UI", ha='center', va='center', fontsize=11, fontweight='bold', color='#6B46C1')
    ax.text(0.71, 0.10, "52-Week Heatmap • True Streaks\nRecharts Telemetry • Mobile Ready", ha='center', va='center', fontsize=8.5, color='#2D3748')

    # Bi-directional arrow between DB and UI
    ax.annotate('', xy=(0.52, 0.14), xytext=(0.48, 0.14), arrowprops=dict(arrowstyle="<->", lw=1.8, color='#4A5568'))

    save_fig(fig, "fig1_1_ecosystem.png")

# ==============================================================================
# Figure 1.2: System Modular Functional Architecture
# ==============================================================================
def make_fig_1_2():
    fig, ax = plt.subplots(figsize=(10, 6))
    ax.axis('off')
    
    ax.text(0.5, 0.95, "CodePulse Modular Functional Architecture", ha='center', va='center', fontsize=14, fontweight='bold', color='#1A365D')
    
    modules = [
        ("1. Auth & Session Security", "bcryptjs (10 salt rounds)\nJWT Stateless Bearer Tokens\nRoute Guarding Middleware", 0.05, 0.65),
        ("2. Platform Ingestion Engine", "LeetCode GraphQL • CodeChef\nGeeksforGeeks • Codeforces REST\n5000ms Timeout & Caching", 0.52, 0.65),
        ("3. Normalization & Taxonomy", "Unified Problem Catalog (2,120+)\n3-Tier Difficulty (Easy/Med/Hard)\n16 Core DSA Topic Classifiers", 0.05, 0.38),
        ("4. Cross-Platform Streak", "Continuous Activity Matrix\nEpoch Timestamp Deduplication\nVerified 119-Day Streaks", 0.52, 0.38),
        ("5. SQLite WAL Persistence", "Native node:sqlite in WAL Mode\n11 Relational 3NF Tables\nReferential Integrity & Cascades", 0.05, 0.11),
        ("6. Edge Visualization Dashboard", "React 18 + Vite + TypeScript\nTailwind CSS Dark Theme\nRecharts Curves & Heatmaps", 0.52, 0.11)
    ]
    
    colors = ['#2B6CB0', '#C53030', '#2F855A', '#D69E2E', '#4A5568', '#6B46C1']
    
    for i, (title, desc, x, y) in enumerate(modules):
        col = colors[i % len(colors)]
        box = patches.FancyBboxPatch((x, y), 0.43, 0.22, boxstyle="round,pad=0.02,rounding_size=0.03", ec=col, fc='#F7FAFC', lw=2)
        ax.add_patch(box)
        # Header banner inside box
        hdr = patches.Rectangle((x, y+0.16), 0.43, 0.06, ec='none', fc=col)
        ax.add_patch(hdr)
        ax.text(x+0.215, y+0.19, title, ha='center', va='center', fontsize=10, fontweight='bold', color='white')
        ax.text(x+0.215, y+0.08, desc, ha='center', va='center', fontsize=8.5, color='#2D3748', linespacing=1.3)

    save_fig(fig, "fig1_2_modular.png")

# ==============================================================================
# Figure 2.1: Operational Workflow: Existing Siloed vs Proposed Unified System
# ==============================================================================
def make_fig_2_1():
    fig, ax = plt.subplots(figsize=(10, 5))
    ax.axis('off')
    
    ax.text(0.5, 0.95, "Operational Workflow Comparison: Existing vs Proposed CodePulse", ha='center', va='center', fontsize=13, fontweight='bold', color='#1A365D')
    
    # Left Box: Existing Fragmented
    left_box = patches.FancyBboxPatch((0.05, 0.10), 0.42, 0.78, boxstyle="round,pad=0.02,rounding_size=0.03", ec='#E53E3E', fc='#FFF5F5', lw=2)
    ax.add_patch(left_box)
    ax.text(0.26, 0.82, "EXISTING SILOED SYSTEM", ha='center', va='center', fontsize=11, fontweight='bold', color='#C53030')
    
    existing_items = [
        "• 4+ Isolated Web Profiles (LC, CC, GfG, CF)",
        "• Broken Streaks: Alternating sites resets daily counter",
        "• Manual Spreadsheets: Hours spent logging URLs",
        "• Inconsistent Difficulties: No common benchmark",
        "• Credential Risks: Tools asking for private passwords",
        "• Unverified Portfolios: Zero recruiter auditability"
    ]
    ax.text(0.08, 0.48, "\n\n".join(existing_items), ha='left', va='center', fontsize=8.5, color='#742A2A', linespacing=1.2)
    
    # Right Box: Proposed CodePulse
    right_box = patches.FancyBboxPatch((0.53, 0.10), 0.42, 0.78, boxstyle="round,pad=0.02,rounding_size=0.03", ec='#38A169', fc='#F0FFF4', lw=2)
    ax.add_patch(right_box)
    ax.text(0.74, 0.82, "PROPOSED CODEPULSE PLATFORM", ha='center', va='center', fontsize=11, fontweight='bold', color='#22543D')
    
    proposed_items = [
        "• Single Unified Dashboard with all accounts linked",
        "• Cross-Platform Streaks: Continuous daily matrix",
        "• 100% Automated Background Synchronization",
        "• Normalized Taxonomy: 3-Tier & 16 Core DSA Topics",
        "• Privacy First: Public usernames only, zero passwords",
        "• Verified Telemetry: Zero-mock empirical records"
    ]
    ax.text(0.56, 0.48, "\n\n".join(proposed_items), ha='left', va='center', fontsize=8.5, color='#22543D', linespacing=1.2)
    
    save_fig(fig, "fig2_1_workflow.png")

# ==============================================================================
# Figure 3.1: Three-Tier System Architecture (React 18 + Node.js 22 + SQLite WAL)
# ==============================================================================
def make_fig_3_1():
    fig, ax = plt.subplots(figsize=(10, 6.2))
    ax.axis('off')
    
    ax.text(0.5, 0.96, "CodePulse Three-Tier System Architecture", ha='center', va='center', fontsize=14, fontweight='bold', color='#1A365D')
    
    # Tier 1: Presentation Layer
    t1_box = patches.FancyBboxPatch((0.10, 0.68), 0.80, 0.22, boxstyle="round,pad=0.02,rounding_size=0.03", ec='#3182CE', fc='#EBF8FF', lw=2)
    ax.add_patch(t1_box)
    ax.text(0.12, 0.84, "TIER 1: PRESENTATION LAYER (CLOUDFLARE PAGES EDGE CDN)", fontsize=10, fontweight='bold', color='#2B6CB0')
    ax.text(0.50, 0.75, "React 18 SPA • TypeScript Strict Mode • Vite 5 • Tailwind CSS Dark Palette\nRecharts SVG Visualizations • Lucide React • Sub-15ms Global Anycast Delivery", ha='center', va='center', fontsize=9, color='#2D3748')

    # Arrow Down
    ax.annotate('HTTPS / JSON REST / Bearer JWT', xy=(0.5, 0.60), xytext=(0.5, 0.68),
                ha='center', va='center', fontsize=8.5, fontweight='bold', color='#4A5568',
                arrowprops=dict(arrowstyle="->", lw=2, color='#3182CE'))

    # Tier 2: Application Layer
    t2_box = patches.FancyBboxPatch((0.10, 0.35), 0.80, 0.25, boxstyle="round,pad=0.02,rounding_size=0.03", ec='#805AD5', fc='#FAF5FF', lw=2)
    ax.add_patch(t2_box)
    ax.text(0.12, 0.54, "TIER 2: APPLICATION & INGESTION LAYER (NODE.JS 22+ EXPRESS)", fontsize=10, fontweight='bold', color='#6B46C1')
    ax.text(0.50, 0.44, "Express 4.21 REST Routing • Helmet Security Headers • IP Rate Limiting (express-rate-limit)\nJWT Auth Middleware • Collector Engine (LeetCode, CodeChef, GfG, Codeforces)\nCross-Platform Streak & Analytics Engine • Zod Request Validation", ha='center', va='center', fontsize=9, color='#2D3748')

    # Arrow Down
    ax.annotate('Native node:sqlite Driver (WAL Mode)', xy=(0.5, 0.27), xytext=(0.5, 0.35),
                ha='center', va='center', fontsize=8.5, fontweight='bold', color='#4A5568',
                arrowprops=dict(arrowstyle="->", lw=2, color='#805AD5'))

    # Tier 3: Persistence Layer
    t3_box = patches.FancyBboxPatch((0.10, 0.05), 0.80, 0.22, boxstyle="round,pad=0.02,rounding_size=0.03", ec='#38A169', fc='#F0FFF4', lw=2)
    ax.add_patch(t3_box)
    ax.text(0.12, 0.21, "TIER 3: DATA PERSISTENCE LAYER (SQLITE 3 IN-PROCESS)", fontsize=10, fontweight='bold', color='#22543D')
    ax.text(0.50, 0.12, "Write-Ahead Logging (WAL) Mode • 11 Relational 3NF Tables • PRAGMA foreign_keys = ON\nAutomated Migration Runner (migrate.js) • Zero Memory Leak Footprint (42 MB RSS)", ha='center', va='center', fontsize=9, color='#2D3748')

    save_fig(fig, "fig3_1_architecture.png")

# ==============================================================================
# Figure 3.2: Level 0 and Level 1 Data Flow Diagram (DFD)
# ==============================================================================
def make_fig_3_2():
    fig, ax = plt.subplots(figsize=(10, 5.5))
    ax.axis('off')
    
    ax.text(0.5, 0.96, "CodePulse Data Flow Diagram (Level 0 & Level 1)", ha='center', va='center', fontsize=13, fontweight='bold', color='#1A365D')
    
    # Left: User
    u_box = patches.FancyBboxPatch((0.05, 0.40), 0.20, 0.35, boxstyle="round,pad=0.02,rounding_size=0.03", ec='#3182CE', fc='#EBF8FF', lw=2)
    ax.add_patch(u_box)
    ax.text(0.15, 0.63, "DEVELOPER\n(USER)", ha='center', va='center', fontsize=11, fontweight='bold', color='#2B6CB0')
    ax.text(0.15, 0.48, "Public Handles\nUser Credentials\nGoal Milestones", ha='center', va='center', fontsize=8.5, color='#4A5568')

    # Center: CodePulse System Core
    core_box = patches.Circle((0.50, 0.55), 0.18, ec='#D69E2E', fc='#FFFFF0', lw=2.5)
    ax.add_patch(core_box)
    ax.text(0.50, 0.58, "0.0\nCODEPULSE\nCORE ENGINE", ha='center', va='center', fontsize=10, fontweight='bold', color='#B7791F')
    ax.text(0.50, 0.46, "Ingestion • Normalization\nStreaks • Analytics", ha='center', va='center', fontsize=7.5, color='#744210')

    # Right: External Coding APIs
    api_box = patches.FancyBboxPatch((0.75, 0.40), 0.20, 0.35, boxstyle="round,pad=0.02,rounding_size=0.03", ec='#38A169', fc='#F0FFF4', lw=2)
    ax.add_patch(api_box)
    ax.text(0.85, 0.63, "EXTERNAL\nPLATFORM APIs", ha='center', va='center', fontsize=11, fontweight='bold', color='#22543D')
    ax.text(0.85, 0.48, "LeetCode GraphQL\nCodeChef Scraper\nGfG & Codeforces", ha='center', va='center', fontsize=8.5, color='#4A5568')

    # Arrows between User and Core
    ax.annotate('', xy=(0.33, 0.60), xytext=(0.25, 0.60), arrowprops=dict(arrowstyle="->", lw=1.8, color='#3182CE'))
    ax.text(0.29, 0.63, "Register/Handles", ha='center', va='center', fontsize=7.5, color='#2B6CB0')
    
    ax.annotate('', xy=(0.25, 0.50), xytext=(0.33, 0.50), arrowprops=dict(arrowstyle="->", lw=1.8, color='#3182CE'))
    ax.text(0.29, 0.47, "Telemetry & Visuals", ha='center', va='center', fontsize=7.5, color='#2B6CB0')

    # Arrows between Core and External APIs
    ax.annotate('', xy=(0.75, 0.60), xytext=(0.67, 0.60), arrowprops=dict(arrowstyle="->", lw=1.8, color='#38A169'))
    ax.text(0.71, 0.63, "Poll Username", ha='center', va='center', fontsize=7.5, color='#22543D')
    
    ax.annotate('', xy=(0.67, 0.50), xytext=(0.75, 0.50), arrowprops=dict(arrowstyle="->", lw=1.8, color='#38A169'))
    ax.text(0.71, 0.47, "Solves / Ratings JSON", ha='center', va='center', fontsize=7.5, color='#22543D')

    # Bottom Data Store Box (DFD Level 1 integration)
    ds_box = patches.FancyBboxPatch((0.25, 0.06), 0.50, 0.18, boxstyle="round,pad=0.02,rounding_size=0.03", ec='#4A5568', fc='#EDF2F7', lw=1.8)
    ax.add_patch(ds_box)
    ax.text(0.50, 0.17, "D1–D4: SQLite 3 Relational Stores", ha='center', va='center', fontsize=10, fontweight='bold', color='#2D3748')
    ax.text(0.50, 0.10, "D1: users/settings • D2: platform_accounts • D3: problems/solves • D4: activity_records", ha='center', va='center', fontsize=8, color='#4A5568')

    # Arrow from Core to DB
    ax.annotate('', xy=(0.50, 0.24), xytext=(0.50, 0.37), arrowprops=dict(arrowstyle="<->", lw=1.8, color='#4A5568'))

    save_fig(fig, "fig3_2_dfd.png")

# ==============================================================================
# Figure 3.3: Database Entity-Relationship (ER) Schema (11 Tables)
# ==============================================================================
def make_fig_3_3():
    fig, ax = plt.subplots(figsize=(10, 6.2))
    ax.axis('off')
    
    ax.text(0.5, 0.96, "CodePulse Database Entity-Relationship (ER) Schema (11 Tables)", ha='center', va='center', fontsize=13, fontweight='bold', color='#1A365D')
    
    # Table representations
    tables = [
        ("users", ["id (PK)", "name", "email (UQ)", "password_hash"], 0.05, 0.65, "#2B6CB0"),
        ("user_settings", ["id (PK)", "user_id (FK)", "auto_sync_interval", "theme"], 0.05, 0.32, "#4A5568"),
        ("platform_accounts", ["id (PK)", "user_id (FK)", "platform", "username", "status"], 0.38, 0.65, "#C53030"),
        ("stat_snapshots", ["id (PK)", "user_id (FK)", "platform", "total_solved", "streak"], 0.72, 0.65, "#DD6B20"),
        ("activity_records", ["id (PK)", "user_id (FK)", "platform", "activity_date", "solves"], 0.72, 0.32, "#D69E2E"),
        ("problems", ["id (PK)", "platform", "external_problem_id", "difficulty", "topic"], 0.38, 0.05, "#38A169"),
        ("user_problems", ["id (PK)", "user_id (FK)", "problem_id (FK)", "solved_at"], 0.05, 0.05, "#319795"),
        ("goals", ["id (PK)", "user_id (FK)", "title", "target", "status"], 0.72, 0.05, "#805AD5"),
    ]
    
    for tname, cols, x, y, col in tables:
        # Table frame
        box = patches.FancyBboxPatch((x, y), 0.23, 0.22, boxstyle="round,pad=0.01,rounding_size=0.02", ec=col, fc='#FAFAFA', lw=1.8)
        ax.add_patch(box)
        # Header
        hdr = patches.Rectangle((x, y+0.16), 0.23, 0.06, ec='none', fc=col)
        ax.add_patch(hdr)
        ax.text(x+0.115, y+0.19, tname, ha='center', va='center', fontsize=9.5, fontweight='bold', color='white')
        col_text = "\n".join(cols)
        ax.text(x+0.02, y+0.08, col_text, ha='left', va='center', fontsize=8, color='#2D3748', linespacing=1.2)

    # Connections / Relational Lines
    # users -> platform_accounts (1:N)
    ax.plot([0.28, 0.38], [0.76, 0.76], color='#718096', lw=1.5, linestyle='--')
    # users -> user_settings (1:1)
    ax.plot([0.16, 0.16], [0.65, 0.54], color='#718096', lw=1.5, linestyle='--')
    # platform_accounts -> stat_snapshots (1:N)
    ax.plot([0.61, 0.72], [0.76, 0.76], color='#718096', lw=1.5, linestyle='--')
    # users -> user_problems (1:N)
    ax.plot([0.16, 0.16], [0.32, 0.27], color='#718096', lw=1.5, linestyle='--')
    # problems -> user_problems (1:N)
    ax.plot([0.38, 0.28], [0.16, 0.16], color='#718096', lw=1.5, linestyle='--')
    # stat_snapshots -> activity_records
    ax.plot([0.83, 0.83], [0.65, 0.54], color='#718096', lw=1.5, linestyle='--')
    # users -> goals
    ax.plot([0.28, 0.72], [0.68, 0.16], color='#CBD5E0', lw=1.0, linestyle=':')

    save_fig(fig, "fig3_3_er_schema.png")

make_fig_1_1()
make_fig_1_2()
make_fig_2_1()
make_fig_3_1()
make_fig_3_2()
make_fig_3_3()
print("All 6 architecture and design diagrams successfully created!")
