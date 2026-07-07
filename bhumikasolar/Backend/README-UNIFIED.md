# Solar CRM - Unified Database Structure

## 🎯 Overview

This unified database structure consolidates the previous separate `solar` and `solar_crm` databases into a single, streamlined database with **10 core tables** that cover all essential functionality.

## 📊 Database Schema

### Core Tables (10 Total)

#### 1. **users** - User & Employee Management
- **Purpose**: Central user management for all roles
- **Key Fields**: `id`, `name`, `email`, `password_hash`, `role`, `city`, `state`, `mobile`, `status`
- **Roles**: ADMIN, MANAGER, CALLING_TEAM, SALES_PERSON, ACCOUNTS, AGENT, INSTALLER
- **Indexes**: role, status, city, state

#### 2. **teams** - Team Management
- **Purpose**: Organize users into teams
- **Key Fields**: `id`, `name`, `state`, `city`, `is_active`
- **Indexes**: city, state, is_active

#### 3. **team_members** - Team Relationships
- **Purpose**: Many-to-many relationship between users and teams
- **Key Fields**: `team_id`, `user_id`, `created_at`
- **Foreign Keys**: teams.id, users.id

#### 4. **locations** - Team Locations
- **Purpose**: Define service locations and assign teams
- **Key Fields**: `id`, `state`, `city`, `team_id`, `team_name`, `is_active`
- **Unique Constraint**: (state, city)
- **Foreign Keys**: teams.id

#### 5. **leads** - Lead Management
- **Purpose**: Customer lead tracking and management
- **Key Fields**: `id`, `lead_code`, `name`, `phone`, `city`, `state`, `team_id`, `source`, `status`
- **Status**: NEW, CONTACTED, QUALIFIED, LOST
- **Foreign Keys**: teams.id, users.id

#### 6. **projects** - Project & Workflow Management
- **Purpose**: Complete project lifecycle management
- **Key Fields**: `id`, `project_code`, `customer_name`, `city`, `state`, `workflow_type`, `system_type`, `current_step_code`, `status`
- **Workflow Types**: NON_LOAN, LOAN, CASH
- **System Types**: ON_GRID, OFF_GRID, HYBRID, ATTA_CHAKKI, COMMERCIAL
- **JSON Fields**: `quotation`, `payments`, `workflow_steps`, `pending_requests`
- **Foreign Keys**: users.id, teams.id

#### 7. **workflow_steps** - Individual Workflow Steps
- **Purpose**: Detailed tracking of each workflow step
- **Key Fields**: `id`, `project_id`, `step_code`, `step_name`, `status`, `notes`, `assigned_to_user_id`, `completed_at`
- **Status**: PENDING, YES, NO, LATER, ISSUE
- **Foreign Keys**: projects.id, users.id
- **Unique Constraint**: (project_id, step_code)

#### 8. **materials** - Materials with Pricing
- **Purpose**: Material catalog with pricing information
- **Key Fields**: `id`, `name`, `category`, `price`, `gst_percent`, `is_active`
- **Indexes**: category, is_active, price

#### 9. **material_options** - Material Options & Variants
- **Purpose**: Variants and options for materials
- **Key Fields**: `id`, `material_id`, `name`, `price`, `rate_per_watt`, `is_active`
- **Foreign Keys**: materials.id
- **Indexes**: material_id, is_active

#### 10. **quotations** - Quotation Management
- **Purpose**: Professional quotation generation and tracking
- **Key Fields**: `id`, `project_id`, `quotation_number`, `system_type`, `total_amount`, `gst_amount`, `final_amount`, `status`
- **Status**: DRAFT, SENT, APPROVED, REJECTED, ACCEPTED
- **JSON Fields**: `items`, `terms`
- **Foreign Keys**: projects.id, users.id

### Supporting Tables

#### 11. **plant_types** - System Type Definitions
- **Purpose**: Define available solar system types
- **Key Fields**: `id`, `code`, `name`, `is_active`
- **Types**: ON_GRID, OFF_GRID, HYBRID, ATTA_CHAKKI, COMMERCIAL

#### 12. **quotation_templates** - Quotation Templates
- **Purpose**: Pre-defined quotation templates for different system types
- **Key Fields**: `id`, `code`, `name`, `is_active`

#### 13. **quotation_template_items** - Template Items
- **Purpose**: Materials and quantities for each template
- **Key Fields**: `id`, `template_id`, `material_id`, `option_id`, `quantity`, `sort_order`
- **Foreign Keys**: quotation_templates.id, materials.id, material_options.id

## 🚀 Setup Instructions

### 1. Environment Configuration

Create a `.env` file in the Backend directory:

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=solar_unified
PORT=3003
```

### 2. Database Initialization

```bash
# Navigate to Backend directory
cd Backend

# Install dependencies
npm install

# Initialize unified database
npm run init-db

# Seed default data
npm run seed-db

# Or run both at once
npm run setup
```

### 3. Migration from Existing Databases

If you have existing data in `solar` and `solar_crm` databases:

```bash
# Run migration script
npm run migrate
```

### 4. Start the Unified Server

```bash
# Development mode with auto-restart
npm run dev

# Production mode
npm start
```

## 📡 API Endpoints

### Authentication
- `POST /api/auth/login` - User login
- `GET /api/auth/me` - Get current user info

### Users & Teams
- `GET /api/users` - List users
- `POST /api/users` - Create user
- `GET /api/users/:id` - Get user details
- `PUT /api/users/:id` - Update user
- `DELETE /api/users/:id` - Delete user
- `GET /api/teams` - List teams
- `GET /api/teams/:teamId/members` - Get team members

### Projects & Workflow
- `GET /api/projects` - List projects
- `POST /api/projects` - Create project
- `GET /api/projects/:id` - Get project details
- `PUT /api/projects/:id` - Update project
- `DELETE /api/projects/:id` - Delete project
- `PUT /api/projects/:projectId/steps/:stepCode` - Update workflow step

### Leads
- `GET /api/leads` - List leads
- `POST /api/leads` - Create lead
- `GET /api/leads/:id` - Get lead details
- `PUT /api/leads/:id` - Update lead
- `DELETE /api/leads/:id` - Delete lead
- `POST /api/leads/:id/convert` - Convert lead to project

### Materials & Quotations
- `GET /api/materials` - List materials with options
- `POST /api/materials` - Create material
- `GET /api/materials/:id` - Get material details
- `PUT /api/materials/:id` - Update material
- `DELETE /api/materials/:id` - Delete material
- `GET /api/materials/templates/:code` - Get quotation template materials
- `GET /api/quotations` - List quotations

### Reference Data
- `GET /api/plant-types` - List system types
- `GET /api/locations` - List locations

### Dashboard
- `GET /api/dashboard/stats` - Dashboard statistics

## 🔧 Key Features

### 1. **Unified Data Structure**
- Single database eliminates data duplication
- Consistent relationships across all entities
- Simplified backup and maintenance

### 2. **Comprehensive User Management**
- All user roles in one table
- Team-based organization
- Location-based assignments

### 3. **Complete Project Lifecycle**
- Lead → Project conversion
- Workflow step tracking
- Status management

### 4. **Flexible Material System**
- Materials with multiple options
- Pricing and GST management
- Template-based quotations

### 5. **Role-Based Access Control**
- Authentication middleware
- Role-based API permissions
- Secure token management

## 📈 Benefits of Unified Structure

1. **Data Integrity**: Single source of truth for all data
2. **Performance**: Optimized queries with proper indexing
3. **Scalability**: Easy to extend and modify
4. **Maintenance**: Simplified backup and updates
5. **Security**: Centralized access control
6. **Reporting**: Unified data for analytics

## 🔄 Migration Notes

The migration script:
- Preserves all existing data
- Maps old table structures to new unified structure
- Maintains relationships and foreign keys
- Handles data type conversions
- Creates missing default values

## 🛠️ Development

### File Structure
```
Backend/
├── unified-db.js              # Database schema and initialization
├── migrate-to-unified.js      # Migration script
├── server-unified.js          # Unified API server
├── api-unified/              # Unified API routes
│   ├── Auth.js              # Authentication middleware
│   ├── Users.js             # User management API
│   ├── Projects.js          # Project management API
│   ├── Materials.js         # Materials management API
│   └── Leads.js             # Lead management API
├── package-unified.json      # Dependencies for unified version
└── README-UNIFIED.md         # This documentation
```

### Environment Variables
- `DB_HOST`: Database host (default: localhost)
- `DB_PORT`: Database port (default: 3306)
- `DB_USER`: Database username (default: root)
- `DB_PASSWORD`: Database password
- `DB_NAME`: Database name (default: solar_unified)
- `PORT`: API server port (default: 3003)

## 🎉 Next Steps

1. Update frontend to use new unified API endpoints
2. Update environment variables to point to `solar_unified` database
3. Test all functionality with the new unified structure
4. Remove old database files after successful migration
5. Update deployment configurations

The unified database structure provides a solid foundation for the Solar CRM application with improved performance, maintainability, and scalability.
