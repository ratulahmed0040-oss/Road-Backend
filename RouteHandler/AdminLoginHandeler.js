const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const AdminSchema = require("../Scheema/AdminSceema");
const Admin = mongoose.model("singupadmin", AdminSchema); // Corrected model name
const CategorySchema = require("../Scheema/CategorySchema");
const Category = mongoose.model("Category", CategorySchema);
const ExperienceScheema = require("../Scheema/Experience");
const Experience = mongoose.model("experience", ExperienceScheema); // Corrected model name
const ProductSchema = require("../Scheema/ProductScheema");

const Products = mongoose.model("product", ProductSchema); // Corrected model name
const CheakLoginControler = require("../MiddleWears/CheakLoginControler");
const saltRounds = 10;
const axios = require("axios");
const nodemailer = require("nodemailer");
const fileUpload = require("express-fileupload");
const multer = require("multer");
const sharp = require("sharp"); // Add sharp for image processing
const path = require("path");
const fs = require("fs-extra");
const FormData = require("form-data");

// const upload = multer({ storage: storage });
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, path.join(__dirname, "../uploads"));
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "-" + file.originalname);
  },
});
// Function to generate a unique ID for categories
const generateExperienceUniqueId = async () => {
  let uniqueId;
  let isUnique = false;

  while (!isUnique) {
    // Generate a random 6-digit number
    uniqueId = Math.floor(100000 + Math.random() * 90000000);
    // Check if the ID already exists in the database
    const existingRecord = await Experience.findOne({ uniqueId });
    if (!existingRecord) {
      isUnique = true; // ID is unique
    }
  }

  return uniqueId;
};
const upload = multer({
  storage: storage,
  fileFilter: function (req, file, cb) {
    const fileExtension = path.extname(file.originalname).toLowerCase();
    const validExtensions = [".jpg", ".jpeg", ".png"];
    if (validExtensions.includes(fileExtension)) {
      cb(null, true);
    } else {
      cb(new Error("Invalid file format. Only .jpg, .jpeg, .png allowed."));
    }
  },
});
const uploads = multer({
  dest: "uploads/", // Folder where images will be saved
  limits: { fileSize: 5 * 1024 * 1024 }, // Max file size 5MB
  fileFilter: (req, file, cb) => {
    const validExtensions = [".jpg", ".jpeg", ".png"];
    const fileExtension = path.extname(file.originalname).toLowerCase();
    if (!validExtensions.includes(fileExtension)) {
      return cb(
        new Error("Invalid file format. Only .jpg, .jpeg, .png allowed.")
      );
    }
    cb(null, true);
  },
});

// Separate function to handle email sending
const sendReadednEmail = (username, bookname) => {
  // Configure nodemailer transporter
  const transporter = nodemailer.createTransport({
    service: "gmail", // Use your email provider
    auth: {
      user: "boiyerpatha@gmail.com", // Your email
      pass: "hcfb zahg wtoh tgmw", // Your app-specific password
    },
  });

  // Prepare email details
  const subject = `${bookname} বইটি আমরা ফিরত পেয়েছি`;
  const message = `আসসালামু আলাইকুম ,\n\n আপনি "${bookname}" বইটি  আমাদের কাছ থেকে নিয়েছিলেন। আমরা বইটি ফিরত পেয়েছি.\n\nধন্যবাদ`;
  const mailOptions = {
    from: "boiyerpatha@gmail.com", // Sender email
    to: username, // User email (must be an email address)
    subject,
    text: message,
  };

  // Send email asynchronously
  transporter.sendMail(mailOptions, (err, info) => {
    if (err) {
      console.error("Error sending rejection email:", err.message || err);
    } else {
    }
  });
};

// Separate function to handle email sending
const sendRejectionEmail = (username, bookname) => {
  // Configure nodemailer transporter
  const transporter = nodemailer.createTransport({
    service: "gmail", // Use your email provider
    auth: {
      user: "boiyerpatha@gmail.com", // Your email
      pass: "hcfb zahg wtoh tgmw", // Your app-specific password
    },
  });

  // Prepare email details
  const subject = `বইয়ের পাতা থেকে বই ফিরত দেওয়ার জন্য অনুরোধ`;
  const message = `আসসালামু আলাইকুম \n\n আপনি আমাদের কাছ থকে "${bookname}" বইটি নিয়েছিলেন আপনাকে বইটি ফিরত দেওয়ার জন্য অনুরোধ করা হলো.\n\nধন্যবাদ.`;
  const mailOptions = {
    from: "boiyerpatha@gmail.com", // Sender email
    to: username, // User email (must be an email address)
    subject,
    text: message,
  };

  // Send email asynchronously
  transporter.sendMail(mailOptions, (err, info) => {
    if (err) {
      console.error("Error sending rejection email:", err.message || err);
    } else {
    }
  });
};

// POST route for adding a book with an image and unique book ID
const generateProductUniqueId = async () => {
  let uniqueId;
  let isUnique = false;

  while (!isUnique) {
    // Generate a random 6-digit number
    uniqueId = Math.floor(100000 + Math.random() * 900000);
    // Check if the ID already exists in the database
    const existingRecord = await Products.findOne({ uniqueId });
    if (!existingRecord) {
      isUnique = true; // ID is unique
    }
  }

  return uniqueId;
};


// Route to add a new product

router.get("/getProducts", async (req, res) => {
  try {
    const products = await Products.find({});
    return res.status(200).json({
      success: true,
      msg: "Products fetched successfully",
      products,
    });
  } catch (err) {
    console.error("Error:", err);
    return res.status(500).json({
      success: false,
      msg: "Failed to fetch products.",
      error: err.message,
    });
  }
});
router.delete("/deleteProduct/:id", async (req, res) => {
  try {
    const product = await Products.findByIdAndDelete(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, msg: "Product not found" });
    }
    res.json({ success: true, msg: "Product deleted successfully" });
  } catch (err) {
    res.status(500).json({ success: false, msg: "Failed to delete product.", error: err.message });
  }
});

router.get("/getProduct/:uniqueId", async (req, res) => {
  try {
    const { uniqueId } = req.params;
    // Find the product by uniqueId
    const product = await Products.findOne({ uniqueId });

    if (!product) {
      return res.status(404).json({ success: false, msg: "Product not found." });
    }

    return res.status(200).json({ success: true, msg: "Product fetched successfully", product });
  } catch (err) {
    console.error("Error:", err);
    return res.status(500).json({ success: false, msg: "Failed to fetch product.", error: err.message });
  }
});
router.get("/getCartProducts", async (req, res) => {
  try {
    const { uniqueIds } = req.query;

    if (!uniqueIds) {
      return res.status(400).json({ success: false, msg: "uniqueIds parameter is required." });
    }

    const uniqueIdArray = uniqueIds.split(",").filter(id => id.trim() !== ""); // Filter out empty strings

    if (uniqueIdArray.length === 0) {
      return res.status(400).json({ success: false, msg: "No valid uniqueIds provided." });
    }

    const products = await Products.find({ uniqueId: { $in: uniqueIdArray } });
   
    if (!products.length) {
      return res.status(404).json({ success: false, msg: "No products found." });
    }

    return res.status(200).json({ success: true, msg: "Products fetched successfully", products });
  } catch (err) {
    console.error("Error:", err);
    return res.status(500).json({ success: false, msg: "Failed to fetch products.", error: err.message });
  }
});


router.post("/addProduct", upload.array("images", 5), async (req, res) => {
  try {
    const { productName, description } = req.body;
    const files = req.files;

    // Validate required fields
    if (!productName || !description) {
      return res.status(400).json({ msg: "Product name and description are required." });
    }

    if (!files || files.length === 0) {
      return res.status(400).json({ msg: "At least one image is required." });
    }

    // Process uploaded images
    const uploadDir = path.join(__dirname, "/uploads");
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const imageUrls = [];
    for (const file of files) {
      const fileExtension = path.extname(file.originalname).toLowerCase();
      const validExtensions = [".jpg", ".jpeg", ".png"];
      if (!validExtensions.includes(fileExtension)) {
        return res.status(400).json({ msg: "Invalid file format. Only .jpg, .jpeg, .png allowed." });
      }

      const fileName = `${Date.now()}-${file.originalname}`;
      const filePath = path.join(uploadDir, fileName);

      await fs.promises.rename(file.path, filePath);

      const imageUrl = `https://shakervaibackend-x886.vercel.app/uploads/${fileName}`;
      imageUrls.push(imageUrl);
    }

    // Generate unique product ID
    const uniqueId = await generateProductUniqueId();

    // Create and save the product
    const product = new Products({
      uniqueId,
      productName,
      description,
      imageUrls,
    });

    await product.save();

    return res.status(200).json({ msg: "Product added successfully", imageUrls });
  } catch (err) {
    console.error("Error:", err);
    return res.status(500).json({ msg: "Failed to process request.", error: err.message });
  }
});



router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res
        .status(400)
        .json({ error: "Email and password are required." });
    }

    // Check if user exists in the database
    const user = await Admin.findOne({ email }); // Ensure 'email' matches correctly
    console.log(user)
    if (!user) {
      return res.status(401).json({ error: "Wrong username or password." });
    }

    // Validate password
    
    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      return res.status(401).json({ error: "Wrong username or password." });
    }

    // Generate token if email and password are valid
    const token = jwt.sign(
      {
        username: user.username,
        userId: user._id,
      },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    res.status(200).json({
      access_token: token,
      message: "Login successful!",
    });
  } catch (error) {
    console.error("Error during login:", error);
    res.status(500).json({ error: "Server error, please try again." });
  }
});


// Route to add a new category
router.post("/addExperience", async (req, res) => {
  try {
    const { experienceName, description } = req.body;

    // Check if experience name or description is missing
    if (!experienceName || !description) {
      return res.status(400).json({ msg: "Experience name and description are required." });
    }

    // Check if the experience already exists (optional, depending on your use case)
    const existingExperience = await Experience.findOne({ experienceName });
    if (existingExperience) {
      return res.status(400).json({ msg: "Experience with this name already exists." });
    }

    // Generate a unique ID for the experience
    const uniqueId = await generateExperienceUniqueId();

    // Create and save the experience
    const experience = new Experience({ uniqueId, experienceName, description });
    await experience.save();

    return res.status(200).json({ msg: "Experience added successfully", experience });
  } catch (err) {
    console.error("Error:", err);
    return res.status(500).json({ msg: "Failed to add experience.", error: err.message });
  }
});



// Route to fetch all categories
router.get("/getCategories", async (req, res) => {
  try {
    const categories = await Category.find({});
    return res.status(200).json({ success: true, msg: "Categories fetched successfully", categories });
  } catch (err) {
    console.error("Error:", err);
    return res.status(500).json({ success: false, msg: "Failed to fetch categories.", error: err.message });
  }
});
// Route to fetch all categories
router.get("/getExperience", async (req, res) => {
  try {
    const experiences = await Experience.find({});
    return res.status(200).json({ success: true, msg: "Experience fetched successfully", experiences });
  } catch (err) {
    console.error("Error:", err);
    return res.status(500).json({ success: false, msg: "Failed to fetch experience.", error: err.message });
  }
});
router.delete("/deleteExperience/:id", async (req, res) => {
  try {
    const { id } = req.params;
    console.log("Deleting experience with ID:", id); // Log to verify the ID

    // Find and delete the experience by its ID
    const experience = await Experience.findByIdAndDelete(id);
    
    if (!experience) {
      return res.status(404).json({ success: false, msg: "Experience not found." });
    }

    return res.status(200).json({ success: true, msg: "Experience deleted successfully." });
  } catch (err) {
    console.error("Error:", err);
    return res.status(500).json({ success: false, msg: "Failed to delete experience.", error: err.message });
  }
});


router.delete("/removeCategory/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const deletedCategory = await Category.findByIdAndDelete(id);
    if (!deletedCategory) {
      return res.status(404).json({ success: false, msg: "Category not found." });
    }

    return res.status(200).json({ success: true, msg: "Category removed successfully." });
  } catch (err) {
    console.error("Error:", err);
    return res.status(500).json({ success: false, msg: "Failed to remove category." });
  }
});
module.exports = router;
