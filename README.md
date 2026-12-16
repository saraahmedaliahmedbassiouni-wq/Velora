# Project Name
VÉLORA

VÉLORA is a modern fashion e-commerce website designed to provide a refined and seamless online shopping experience. Built around the concept of timeless elegance, the website showcases a curated collection of women's, men's, and unisex fashion pieces, including clothing, shoes, bags, and accessories.

The platform allows visitors to browse and explore products, view individual product details, and interact with a dynamic product catalogue. It also provides product management functionality, allowing administrators to add, edit, and delete products. Visitors can register, log in, and submit messages through the contact form, with submitted data stored in MongoDB.

VÉLORA combines an elegant, minimalist design with practical e-commerce functionality, creating a user-friendly experience while demonstrating full-stack web development concepts using HTML, CSS, JavaScript, Node.js, Express.js, and MongoDB.


## Team members

| Full name | Student ID | Main contribution |
|---|---|---|
| Zeina Ameer Mohammed      | 2406242734 | About page, Products/Shop page, Manage page, Contact page |
| Eman Ali Abdelhamid       | 2406241246 | Landing/Home page |
| Roaa Hesham Elsayed       | 2406247582 | Landing/Home page |
| Sara Ahmed Ali            | 2406241505 | Shopping Cart page  |
| Haneen Mohammed Salheen   | 2406241227 | checkout page |
| Abdelrahman Akram Ibrahim | 2406242071 | Login Page, Registration page |

## Tech Stack

  ### Frontend
- HTML5 – website structure and pages.
- CSS3 – styling, layouts, responsive design, and light/dark themes.
- JavaScript – user interactions, form validation, and communication with the backend using Fetch API.

  ### Backend
- Node.js – JavaScript runtime.
- Express.js – backend server and REST API.
- MongoDB Atlas – cloud database for storing product and visitor-submitted data.
- Mongoose – MongoDB object modeling and database operations.
- JSON Web Token (JWT) – user authentication.
- bcrypt – password hashing.
- Nodemon – automatically restarts the server during development.

## Project structure

Velora/
├── backend/

│   ├── models/

│   ├── data.js

│   ├── seed.js

│   ├── server.js

│   ├── package.json

│   └── .env.example

└── frontend/

    ├── landing.html
    
    ├── shop.html
    
    ├── product.html
    
    ├── manage.html
    
    ├── about.html
    
    ├── contact.html
    
    ├── cart.html
    
    ├── checkout.html
    
    └── assets, images, CSS and JavaScript files


## How to Run

### Prerequisites
- Node.js and npm installed.
- A MongoDB database (MongoDB Atlas or a locally installed MongoDB Community Server).

### Environment Variables
Create a `.env` file inside the `backend` folder:

MONGODB_URI= your_mongodb_connection_string but you need MongoDB Community Server installed and running locally, default is mongodb://127.0.0.1:27017/velora
PORT=5000
JWT_SECRET= random generated number from vs code terminal by (node -e "console.log(require('crypto').randomBytes(64).toString('hex'))") 

### Installation and Setup

1. Open a terminal inside the backend folder.
2. Install the required packages:

   npm install

3. Seed the database with the initial product data:

   npm run seed

4. Start the backend server:

   npm run dev

The backend will run at:
http://localhost:5000 . Do not open the HTML files directly with `file://`; the pages use the backend API.

The seed script inserts the 50 existing VÉLORA products. Re-running `npm run seed` replaces the Products, Categories and Reviews collections with the seed data.

## Database collections

### Products (main collection)

Fields include `sku`, `name`, `price`, `category`, `group`, `colour`, `sizes`, `image`, `description`, `stock`, `featured` and `active`. The seed data contains 50 products.

### ContactMessages (visitor-created collection)

Fields include `name`, `email`, `subject`, `message` and `status`, plus Mongoose timestamps. Contact form submissions are saved permanently in MongoDB.

### Categories

Fields include `name`, `image`, `alt`, `link` and `order`. The seed data contains 4 categories.

### Reviews

Fields include `name`, `quote`, `image`, `rating` and `order`. The seed data contains 8 sample reviews.

## API Routes

The VÉLORA backend provides the following REST API endpoints:

### 1. Health Check

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Checks whether the server is running and whether MongoDB is connected. |

### 2. Authentication Routes

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Registers a new user account using name, email, and password. Returns a JWT authentication token. |
| POST | `/api/auth/login` | Authenticates an existing user using email and password. Returns a JWT authentication token. |

### 3. Product Routes

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/products` | Retrieves all active products. Supports filtering by category using `?category=` and by featured status using `?featured=true`. |
| GET | `/api/products/:id` | Retrieves a single product using its MongoDB ID. |
| POST| `/api/products` | Creates a new product with the required product information. |
| PUT | `/api/products/:id` | Updates an existing product using its MongoDB ID. |
| DELETE | `/api/products/:id` | Deletes a product using its MongoDB ID. |

### 4. Contact Message Routes

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/messages` | Retrieves all submitted contact messages, sorted from newest to oldest. |
| POST | `/api/messages` | Submits and saves a new contact message containing the visitor's name, email, subject, and message. |

### 5. Landing Page Routes

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/categories` | Retrieves the collection cards shown on the landing page. |
| GET | `/api/reviews` | Retrieves the customer reviews shown on the landing page. |

### Error Handling

The API uses the following HTTP status codes:

- **200 OK:** Request completed successfully.
- **201 Created:** A new user, product, or contact message was created.
- **400 Bad Request:** Missing required fields, invalid input, or invalid MongoDB ID.
- **401 Unauthorized:** Invalid login credentials.
- **404 Not Found:** Requested product or route does not exist.
- **409 Conflict:** An account or product with duplicate information already exists.
- **500 Internal Server Error:** Unexpected server-side error.


## Screenshots

### Landing page

![Landing page 1](Velora%20website%20pictures/Landing%201%20dark.png)

![Landing page 2](Velora%20website%20pictures/landing%202%20dark.png)

![Landing page 3](Velora%20website%20pictures/landing%203%20dark.png)

![Landing page 4](Velora%20website%20pictures/landing%204%20dark.png)

![Landing page 5](Velora%20website%20pictures/landing%205%20dark.png)

![Landing page 6](Velora%20website%20pictures/landing%206%20dark.png)

![Landing page 7](Velora%20website%20pictures/landing%207%20dark.png)

![Landing page 8](Velora%20website%20pictures/landing%208%20light.png)

![Landing page 9](Velora%20website%20pictures/landing%209%20light.png)

![Landing page 10](Velora%20website%20pictures/landing%2010%20light.png)

![Landing page 11](Velora%20website%20pictures/landing%2011%20light.png)

![Landing page 12](Velora%20website%20pictures/landing%2012%20light.png)

### Shop

![Shop page 1](Velora%20website%20pictures/shop%201.png)

![Shop page 2](Velora%20website%20pictures/shop%202.png)

### About

![About page](Velora%20website%20pictures/about.png)

### Contact

![Contact page](Velora%20website%20pictures/contact.png)

### Login

![Login page](Velora%20website%20pictures/Login.png)

### Registration

![Registration page](Velora%20website%20pictures/Registration.png)

### Cart

![Cart page](Velora%20website%20pictures/cart.png)

### Checkout

![Checkout page 1](Velora%20website%20pictures/checkout%201.png)

![Checkout page 2](Velora%20website%20pictures/checkout%202.png)

### Order confirmation

![Order confirmation page](Velora%20website%20pictures/order%20confirmation.png)


## Security and GitHub submission

The `backend/.gitignore` excludes `.env` and `node_modules`. Never commit your real `.env` file. Upload the complete `backend/` and `frontend/` folders to a public GitHub repository and verify the repository in a private/incognito browser window.
