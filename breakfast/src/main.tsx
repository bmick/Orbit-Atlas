import {createRoot} from "react-dom/client";
import RecipeLibrary from "./RecipeLibrary";
const root=createRoot(document.getElementById("root")!);
async function load(){
 const res=await fetch("/api/recipes");
 if(!res.ok) throw Error();
 const {recipes,owner,spanish}=await res.json();
 root.render(<RecipeLibrary initialRecipes={recipes} initialSpanish={spanish} canEdit={owner} authHref={owner?"/logout":"/login"} authLabel={owner?"Owner mode":"Owner sign in"}/>);
}
load().catch(()=>root.render(<button onClick={()=>location.reload()}>Reload recipes / Volver a cargar</button>));
