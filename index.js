require('dotenv').config();
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');

const app = express();
const port = process.env.PORT || 5000;

// ======= CORS =======
app.use(cors({
  origin: [
    "http://localhost:5173", // frontend
    "https://lost-and-found-hazel.vercel.app"
  ],
  credentials: true,
}));

app.use(express.json());
app.use(cookieParser());

// ======= MongoDB =======
const uri = `mongodb+srv://${process.env.DB_USER_NAME}:${process.env.DB_USER_PASS}@cluster0.eoybt2t.mongodb.net/?retryWrites=true&w=majority`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

// ======= JWT Middleware =======
const verifyJWT = (req, res, next) => {
  const token = req.cookies.token;
  if (!token) return res.status(401).json({ message: 'Unauthorized: No token' });

  jwt.verify(token, process.env.JWT_SECRET_KEY, (err, decoded) => {
    if (err) return res.status(401).json({ message: 'Unauthorized: Invalid token' });
    req.decoded = decoded;
    next();
  });
};

async function run() {
  try {
    await client.connect();
    const db = client.db('lost&found');
    const usersCollection = db.collection('users');
    const itemsCollection = db.collection('items');
    const recoveredCollection = db.collection('recovered');

    // ======= JWT Route =======
    app.post('/jwt', async (req, res) => {
      const { email } = req.body;
      if (!email) return res.status(400).json({ message: "Email required" });

      const token = jwt.sign({ userEmail: email }, process.env.JWT_SECRET_KEY, { expiresIn: '20d' });
      res.cookie('token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict'
      });
      res.json({ success: true, token });
    });

    // ======= Add Item =======
    app.post('/items', verifyJWT, async (req, res) => {
      try {
        const itemData = req.body;
        if (!itemData.status) itemData.status = 'pending';

        const result = await itemsCollection.insertOne(itemData);
        res.status(201).json({ success: true, insertedId: result.insertedId });
      } catch (err) {
        console.error("Add item error:", err);
        res.status(500).json({ success: false, message: "Failed to add item" });
      }
    });

    // ======= Get all items =======
    app.get('/items', async (req, res) => {
      const items = await itemsCollection.find().toArray();
      res.json(items);
    });

    // ======= Get single item =======
    app.get('/items/:id', async (req, res) => {
      const id = req.params.id;
      const item = await itemsCollection.findOne({ _id: new ObjectId(id) });
      res.json(item);
    });


//////////////
// DELETE /items/:id
app.delete('/items/:id', verifyJWT, async (req, res) => {
  try {
    const id = req.params.id;
    const result = await itemsCollection.deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount > 0) {
      res.json({ success: true, deletedCount: result.deletedCount });
    } else {
      res.status(404).json({ success: false, message: "Item not found" });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Failed to delete item" });
  }
});


    //
// ======= Update Item =======
app.put('/items/:id', verifyJWT, async (req, res) => {
  try {
    const id = req.params.id;
    const updatedItem = req.body;

    const filter = { _id: new ObjectId(id) };
    const updateDoc = {
      $set: {
        postType: updatedItem.postType,
        thumbnail: updatedItem.thumbnail,
        title: updatedItem.title,
        description: updatedItem.description,
        category: updatedItem.category,
        location: updatedItem.location,
        date: updatedItem.date,
        userName: updatedItem.userName,
        userEmail: updatedItem.userEmail,
        userImage: updatedItem.userImage,
        status: updatedItem.status,
      },
    };
    const result = await itemsCollection.updateOne(filter, updateDoc);

    if (result.modifiedCount > 0) {
      res.json({ success: true, message: "Item updated successfully" });
    } else {
      res.json({ success: false, message: "No changes made or item not found" });
    }
  } catch (err) {
    console.error("Update error:", err);
    res.status(500).json({ success: false, message: "Failed to update item" });
  }
});



    // ======= Recovered Items =======
    app.post('/recovered', verifyJWT, async (req, res) => {
      try {
        const {
          itemId,
          title,
          thumbnail,
          postType,
          recoveredLocation,
          recoveredDate,
          recoveredBy
        } = req.body;

        if (!itemId || !recoveredLocation || !recoveredDate || !recoveredBy) {
          return res.status(400).json({ message: "Missing required fields" });
        }

        const recoveredData = {
          itemId,
          title,
          thumbnail,
          postType,
          recoveredLocation,
          recoveredDate: new Date(recoveredDate),
          recoveredBy,
          createdAt: new Date()
        };

        const result = await recoveredCollection.insertOne(recoveredData);

        await itemsCollection.updateOne(
          { _id: new ObjectId(itemId) },
          { $set: { status: "recovered", recoveredLocation, recoveredDate: new Date(recoveredDate) } }
        );

        res.status(201).json({ success: true, recoveredId: result.insertedId });
      } catch (err) {
        console.error("Recovery error:", err);
        res.status(500).json({ success: false, message: "Failed to save recovery info" });
      }
    });

    app.listen(port, () => console.log(`Server running on port ${port}`));
  } catch (err) {
    console.error(err);
  }
}

run().catch(console.dir);
