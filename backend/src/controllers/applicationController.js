import {prisma} from "../config/db.js";

/*
CLIENT
POST /applications/:id/approve-interest
POST /applications/:id/reject
POST /applications/:id/accept

TALENT
POST /applications/:id/decline
POST /applications/:id/submit
GET /me/applications

*/


const viewMyApplications = async (req,res) => { //TODO
    try{
        
        

    }  catch (err) {
        console.error(err);
        res.status(500).json({error: "Nie udało się wyświetlić aplikacji do castingu"});
    };
    

};

export {viewMyApplications};